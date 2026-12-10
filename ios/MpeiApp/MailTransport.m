#import <React/RCTBridgeModule.h>
#import <React/RCTUtils.h>
#import <CommonCrypto/CommonDigest.h>
#import <CoreFoundation/CFStringEncodingExt.h>
#import <ImageIO/ImageIO.h>
#import <Security/Security.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <string.h>

static const NSUInteger MailAttachmentLimit = 12 * 1024 * 1024;
static const NSUInteger MailOfflineAttachmentLimit = 12000000;
static const NSUInteger MailTextLimit = 256 * 1024;
static NSString *const MailOrigin = @"https://mail.mpei.ru";
static NSString *const MailLogonPage = @"https://mail.mpei.ru/CookieAuth.dll?GetLogon?curl=Z2FowaZ2F&reason=0&formdir=2";
static NSString *const MailSendPath = @"/owa/?ae=PreFormAction&t=IPM.Note&a=Send";
static NSString *const MailAttachmentAddPath = @"/owa/?ae=Dialog&t=Attach&a=Add";
static const NSUInteger MailOutgoingLimit = 10 * 1024 * 1024;

@interface MailTransport : NSObject <RCTBridgeModule, NSURLSessionDownloadDelegate, UIDocumentPickerDelegate>
@property(nonatomic, strong) NSURLSession *session;
@property(nonatomic, strong) NSURLSessionDownloadTask *attachmentTask;
@property(nonatomic) NSUInteger attachmentGeneration;
@property(nonatomic, strong) NSSet<NSString *> *offlinePaths;
@property(nonatomic, strong) NSURLSessionDownloadTask *offlineTask;
@property(nonatomic, copy) NSString *offlineTaskPath;
@property(nonatomic, copy) RCTPromiseResolveBlock offlineResolve;
@property(nonatomic, copy) RCTPromiseRejectBlock offlineReject;
@property(nonatomic, strong) NSMutableDictionary<NSString *, NSDictionary *> *outgoingFiles;
@property(nonatomic, copy) RCTPromiseResolveBlock pickerResolve;
@property(nonatomic, copy) RCTPromiseRejectBlock pickerReject;
@property(nonatomic, strong) UIDocumentInteractionController *attachmentInteraction;
@end

@implementation MailTransport
RCT_EXPORT_MODULE(MpeiMailTransport)

+ (BOOL)requiresMainQueueSetup { return NO; }

- (NSURL *)outgoingDirectory
{
  NSURL *cache = [NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  return [cache URLByAppendingPathComponent:@"mail-outgoing" isDirectory:YES];
}

- (instancetype)init
{
  if ((self = [super init])) {
    _outgoingFiles = [NSMutableDictionary dictionary];
    [NSFileManager.defaultManager removeItemAtURL:[self outgoingDirectory] error:NULL];
  }
  return self;
}

- (dispatch_queue_t)methodQueue
{
  static dispatch_queue_t queue;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    queue = dispatch_queue_create("com.mpeiapp.mail", DISPATCH_QUEUE_SERIAL);
  });
  return queue;
}

static NSDictionary *MailSignInKey(void)
{
  return @{
    (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService: @"ru.NoobDragons.MpeiApp.mail",
    (__bridge id)kSecAttrAccount: @"sign-in",
  };
}

RCT_EXPORT_METHOD(loadSignInPreference:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSMutableDictionary *query = [MailSignInKey() mutableCopy];
  query[(__bridge id)kSecReturnData] = @YES;
  CFTypeRef result = NULL;
  OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &result);
  NSData *data = CFBridgingRelease(result);
  NSString *value = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
  if (status == errSecItemNotFound) resolve(nil);
  else if (status == errSecSuccess && value) resolve(value);
  else reject(@"MAIL_STORAGE", @"Could not restore the mail sign-in preference", nil);
}

RCT_EXPORT_METHOD(saveSignInPreference:(NSString *)value
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSDictionary *key = MailSignInKey();
  NSData *data = [value dataUsingEncoding:NSUTF8StringEncoding];
  if (!data) {
    reject(@"MAIL_STORAGE", @"Invalid mail sign-in preference", nil);
    return;
  }
  NSDictionary *attributes = @{
    (__bridge id)kSecValueData: data,
    (__bridge id)kSecAttrAccessible: (__bridge id)kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
  };
  OSStatus status = SecItemUpdate((__bridge CFDictionaryRef)key, (__bridge CFDictionaryRef)attributes);
  if (status == errSecItemNotFound) {
    NSMutableDictionary *item = [key mutableCopy];
    [item addEntriesFromDictionary:attributes];
    status = SecItemAdd((__bridge CFDictionaryRef)item, NULL);
  }
  if (status == errSecSuccess) resolve(nil);
  else reject(@"MAIL_STORAGE", @"Could not save the mail sign-in preference", nil);
}

- (void)URLSession:(NSURLSession *)session
              task:(NSURLSessionTask *)task
willPerformHTTPRedirection:(NSHTTPURLResponse *)response
        newRequest:(NSURLRequest *)request
 completionHandler:(void (^)(NSURLRequest *))completionHandler
{
  completionHandler(nil);
}

- (NSURLRequest *)requestForPath:(NSString *)path
{
  NSURL *url = [NSURL URLWithString:[MailOrigin stringByAppendingString:path]];
  if (!url || ![url.host isEqualToString:@"mail.mpei.ru"]) return nil;
  return [NSURLRequest requestWithURL:url];
}

- (NSMutableURLRequest *)postForm:(NSString *)form path:(NSString *)path referer:(NSString *)referer
{
  NSMutableURLRequest *request = [[self requestForPath:path] mutableCopy];
  if (!request) return nil;
  for (NSHTTPCookie *cookie in [self.session.configuration.HTTPCookieStorage cookiesForURL:request.URL]) {
    if (![cookie.name isEqualToString:@"UserContext"]) continue;
    // OWA Light uses UserContext for hidcanary and preserves the separate X-OWA-CANARY form field.
    NSCharacterSet *allowed = [NSCharacterSet characterSetWithCharactersInString:@"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"];
    NSString *encoded = [cookie.value stringByAddingPercentEncodingWithAllowedCharacters:allowed];
    NSMutableArray<NSString *> *fields = [[form componentsSeparatedByString:@"&"] mutableCopy];
    for (NSUInteger index = 0; index < fields.count; index++) {
      if ([fields[index] hasPrefix:@"hidcanary="] && encoded) {
        fields[index] = [@"hidcanary=" stringByAppendingString:encoded];
        form = [fields componentsJoinedByString:@"&"];
        break;
      }
    }
    break;
  }
  request.HTTPMethod = @"POST";
  request.HTTPBody = [form dataUsingEncoding:NSUTF8StringEncoding];
  [request setValue:@"application/x-www-form-urlencoded; charset=UTF-8" forHTTPHeaderField:@"Content-Type"];
  [request setValue:MailOrigin forHTTPHeaderField:@"Origin"];
  [request setValue:[MailOrigin stringByAppendingString:referer] forHTTPHeaderField:@"Referer"];
  return request;
}

RCT_EXPORT_METHOD(pickOutgoingFiles:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIViewController *presenter = RCTPresentedViewController();
    if (!presenter || self.pickerResolve) {
      reject(@"MAIL_FILES", @"Could not open document picker", nil);
      return;
    }
    UIDocumentPickerViewController *picker = [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[UTTypeData] asCopy:YES];
    picker.allowsMultipleSelection = YES;
    picker.delegate = self;
    self.pickerResolve = resolve;
    self.pickerReject = reject;
    [presenter presentViewController:picker animated:YES completion:nil];
  });
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller
{
  RCTPromiseResolveBlock resolve = self.pickerResolve;
  self.pickerResolve = nil;
  self.pickerReject = nil;
  if (resolve) resolve(@[]);
}

- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls
{
  RCTPromiseResolveBlock resolve = self.pickerResolve;
  RCTPromiseRejectBlock reject = self.pickerReject;
  self.pickerResolve = nil;
  self.pickerReject = nil;
  if (!resolve || !reject) return;
  dispatch_async(self.methodQueue, ^{
    NSFileManager *manager = NSFileManager.defaultManager;
    NSURL *directory = [self outgoingDirectory];
    NSMutableArray *picked = [NSMutableArray array];
    unsigned long long bytes = 0;
    for (NSDictionary *file in self.outgoingFiles.allValues) bytes += [file[@"size"] unsignedLongLongValue];
    BOOL valid = urls.count + self.outgoingFiles.count <= 10 &&
      [manager createDirectoryAtURL:directory withIntermediateDirectories:YES attributes:nil error:NULL];
    for (NSURL *url in urls) {
      if (!valid) break;
      NSNumber *size = nil;
      NSNumber *regular = nil;
      [url getResourceValue:&size forKey:NSURLFileSizeKey error:NULL];
      [url getResourceValue:&regular forKey:NSURLIsRegularFileKey error:NULL];
      bytes += size.unsignedLongLongValue;
      NSString *identifier = NSUUID.UUID.UUIDString;
      NSURL *target = [directory URLByAppendingPathComponent:identifier];
      valid = size && regular.boolValue && bytes <= MailOutgoingLimit &&
        [manager copyItemAtURL:url toURL:target error:NULL];
      if (!valid) break;
      NSString *name = url.lastPathComponent.length ? url.lastPathComponent : @"attachment";
      self.outgoingFiles[identifier] = @{@"url": target, @"name": name, @"size": size};
      [picked addObject:@{@"id": identifier, @"name": name, @"size": size}];
    }
    if (valid) resolve(picked);
    else {
      for (NSDictionary *file in picked) [self removeOutgoingFile:file[@"id"]];
      reject(@"MAIL_FILES", @"Could not import selected files within the attachment limit", nil);
    }
  });
}

- (void)removeOutgoingFile:(NSString *)identifier
{
  NSURL *url = self.outgoingFiles[identifier][@"url"];
  if (url) [NSFileManager.defaultManager removeItemAtURL:url error:NULL];
  [self.outgoingFiles removeObjectForKey:identifier];
}

RCT_EXPORT_METHOD(releaseOutgoingFile:(NSString *)identifier)
{
  [self removeOutgoingFile:identifier];
}

static void AppendMailPart(NSMutableData *target, NSString *text)
{
  [target appendData:[text dataUsingEncoding:NSUTF8StringEncoding]];
}

RCT_EXPORT_METHOD(uploadOutgoingFile:(NSString *)identifier form:(NSString *)form
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSDictionary *file = self.outgoingFiles[identifier];
  NSData *content = file ? [NSData dataWithContentsOfURL:file[@"url"]] : nil;
  NSMutableURLRequest *request = [self postForm:form path:MailAttachmentAddPath referer:@"/owa/?ae=Dialog&t=Attach"];
  if (!content || content.length > MailOutgoingLimit || !request) {
    reject(@"MAIL_FILES", @"Attachment unavailable", nil);
    return;
  }
  NSString *urlEncoded = [[NSString alloc] initWithData:request.HTTPBody encoding:NSUTF8StringEncoding];
  NSURLComponents *query = [NSURLComponents new];
  query.percentEncodedQuery = [urlEncoded stringByReplacingOccurrencesOfString:@"+" withString:@"%20"];
  NSString *boundary = NSUUID.UUID.UUIDString;
  NSMutableData *data = [NSMutableData data];
  for (NSURLQueryItem *item in query.queryItems) {
    if ([item.name rangeOfString:@"^[A-Za-z0-9_-]+$" options:NSRegularExpressionSearch].location == NSNotFound) continue;
    AppendMailPart(data, [NSString stringWithFormat:@"--%@\r\nContent-Disposition: form-data; name=\"%@\"\r\n\r\n%@\r\n",
      boundary, item.name, item.value ?: @""]);
  }
  NSString *name = file[@"name"];
  name = [[name componentsSeparatedByCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"\r\n\"\\"]]
    componentsJoinedByString:@"_"];
  AppendMailPart(data, [NSString stringWithFormat:@"--%@\r\nContent-Disposition: form-data; name=\"attach\"; filename=\"%@\"\r\nContent-Type: application/octet-stream\r\n\r\n",
    boundary, name]);
  [data appendData:content];
  AppendMailPart(data, [NSString stringWithFormat:@"\r\n--%@--\r\n", boundary]);
  request.HTTPBody = data;
  [request setValue:[@"multipart/form-data; boundary=" stringByAppendingString:boundary] forHTTPHeaderField:@"Content-Type"];
  [self messageAction:request resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(submitDialog:(NSString *)path form:(NSString *)form
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  BOOL allowed = [@[@"/owa/?ae=PreFormAction&t=IPM.Note&a=Attach", @"/owa/?ae=Item&t=IPM.Note&a=New",
    @"/owa/?ae=Item&t=IPM.Note&s=Draft&a=Open"] containsObject:path] ||
    [path rangeOfString:@"^/owa/\\?ae=(Dialog&t=IPF\\.Note&a=Move|PreFormAction&a=Move&t=IPF\\.Note)&fid=[a-zA-Z0-9._~%!-]+$"
                 options:NSRegularExpressionSearch].location != NSNotFound;
  if (!allowed) {
    reject(@"MAIL_REQUEST", @"Invalid mail dialog request", nil);
    return;
  }
  [self messageAction:[self postForm:form path:path referer:@"/owa/"] resolve:resolve reject:reject];
}

- (NSURL *)redirectTarget:(NSHTTPURLResponse *)response
{
  if (response.statusCode != 302 && response.statusCode != 303) return nil;
  NSString *location = [response valueForHTTPHeaderField:@"Location"];
  if (!location.length) return nil;
  NSURL *target = [NSURL URLWithString:location relativeToURL:response.URL].absoluteURL;
  if (![target.scheme isEqualToString:@"https"] || ![target.host.lowercaseString isEqualToString:@"mail.mpei.ru"] ||
      (target.port && target.port.integerValue != 443) || target.user.length || target.password.length) return nil;
  return target;
}

- (BOOL)isLogonPage:(NSURL *)url
{
  return [url.path.lowercaseString isEqualToString:@"/cookieauth.dll"] &&
    [url.query.lowercaseString hasPrefix:@"getlogon"];
}

- (BOOL)requiresSignIn:(NSURLResponse *)response
{
  if (![response isKindOfClass:NSHTTPURLResponse.class]) return NO;
  NSHTTPURLResponse *http = (NSHTTPURLResponse *)response;
  return http.statusCode == 401 || http.statusCode == 440 || [self isLogonPage:[self redirectTarget:http]];
}

- (NSURL *)offlineDirectory
{
  NSURL *support = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory
                                                       inDomains:NSUserDomainMask].firstObject;
  return [support URLByAppendingPathComponent:@"mail-offline" isDirectory:YES];
}

- (NSURL *)offlineFileForPath:(NSString *)path
{
  NSData *data = [path dataUsingEncoding:NSUTF8StringEncoding];
  unsigned char digest[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(data.bytes, (CC_LONG)data.length, digest);
  NSMutableString *name = [NSMutableString stringWithCapacity:sizeof(digest) * 2];
  for (NSUInteger i = 0; i < sizeof(digest); i++) [name appendFormat:@"%02x", (unsigned int)digest[i]];
  return [[self offlineDirectory] URLByAppendingPathComponent:name];
}

- (BOOL)writeOfflineData:(NSData *)data toURL:(NSURL *)file
{
  NSURL *folder = [self offlineDirectory];
  NSFileManager *files = NSFileManager.defaultManager;
  if (!data || ![files createDirectoryAtURL:folder withIntermediateDirectories:YES
                                 attributes:@{NSFileProtectionKey: NSFileProtectionComplete} error:NULL] ||
      ![folder setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:NULL]) return NO;
  if (![data writeToURL:file options:NSDataWritingAtomic | NSDataWritingFileProtectionComplete error:NULL]) return NO;
  if ([file setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:NULL]) return YES;
  [files removeItemAtURL:file error:NULL];
  return NO;
}

- (NSArray<NSString *> *)availableOfflinePaths:(NSArray<NSString *> *)paths
{
  NSMutableArray<NSString *> *available = [NSMutableArray array];
  for (NSString *path in paths) {
    if ([NSFileManager.defaultManager fileExistsAtPath:[self offlineFileForPath:path].path]) [available addObject:path];
  }
  return available;
}

- (void)finishOfflineDownload:(NSString *)error
{
  RCTPromiseResolveBlock resolve = self.offlineResolve;
  RCTPromiseRejectBlock reject = self.offlineReject;
  self.offlineTask = nil;
  self.offlineTaskPath = nil;
  self.offlineResolve = nil;
  self.offlineReject = nil;
  if (error && reject) reject(error, @"Offline attachment unavailable", nil);
  else if (resolve) resolve(nil);
}

- (void)cancelOfflineDownload
{
  [self.offlineTask cancel];
  [self finishOfflineDownload:@"MAIL_REQUEST"];
}

RCT_EXPORT_METHOD(loadOfflineInbox:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURL *index = [[self offlineDirectory] URLByAppendingPathComponent:@"inbox"];
  if (![NSFileManager.defaultManager fileExistsAtPath:index.path]) {
    resolve(nil);
    return;
  }
  NSString *data = [NSString stringWithContentsOfURL:index encoding:NSUTF8StringEncoding error:NULL];
  if (data) resolve(data);
  else reject(@"MAIL_STORAGE", @"Could not read the offline inbox", nil);
}

RCT_EXPORT_METHOD(saveOfflineInbox:(NSString *)data paths:(NSArray<NSString *> *)paths
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURL *folder = [self offlineDirectory];
  if (![self writeOfflineData:[data dataUsingEncoding:NSUTF8StringEncoding]
                        toURL:[folder URLByAppendingPathComponent:@"inbox"]]) {
    reject(@"MAIL_STORAGE", @"Could not save the offline inbox", nil);
    return;
  }
  self.offlinePaths = [NSSet setWithArray:paths];
  if (self.offlineTaskPath && ![self.offlinePaths containsObject:self.offlineTaskPath]) [self cancelOfflineDownload];
  NSMutableSet<NSString *> *keep = [NSMutableSet setWithObject:@"inbox"];
  for (NSString *path in paths) [keep addObject:[self offlineFileForPath:path].lastPathComponent];
  NSFileManager *files = NSFileManager.defaultManager;
  for (NSURL *entry in [files contentsOfDirectoryAtURL:folder includingPropertiesForKeys:nil options:0 error:NULL]) {
    if (![keep containsObject:entry.lastPathComponent]) [files removeItemAtURL:entry error:NULL];
  }
  resolve([self availableOfflinePaths:paths]);
}

RCT_EXPORT_METHOD(offlineAttachmentPaths:(NSArray<NSString *> *)paths
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  resolve([self availableOfflinePaths:paths]);
}

RCT_EXPORT_METHOD(cancelOfflineDownloads)
{
  [self cancelOfflineDownload];
}

RCT_EXPORT_METHOD(clearOfflineInbox:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self cancelOfflineDownload];
  self.offlinePaths = nil;
  [self clearPreview];
  NSFileManager *files = NSFileManager.defaultManager;
  NSURL *cache = [files URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  [files removeItemAtURL:[cache URLByAppendingPathComponent:@"mail-open-in"] error:NULL];
  NSURL *folder = [self offlineDirectory];
  if (![files fileExistsAtPath:folder.path] || [files removeItemAtURL:folder error:NULL]) resolve(nil);
  else reject(@"MAIL_STORAGE", @"Could not clear the offline inbox", nil);
}

RCT_EXPORT_METHOD(discardSession:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self clearPreview];
  [self cancelOfflineDownload];
  [self.session invalidateAndCancel];
  self.session = nil;
  resolve(nil);
}

- (void)read:(NSString *)path resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  NSURLRequest *request = [self requestForPath:path];
  if (!request) {
    reject(@"MAIL_REQUEST", @"Invalid mail request", nil);
    return;
  }
  [[self.session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
    if (error || ![response isKindOfClass:NSHTTPURLResponse.class]) {
      reject(@"MAIL_NETWORK", @"Mail server unavailable", nil);
      return;
    }
    NSInteger status = ((NSHTTPURLResponse *)response).statusCode;
    if ([self requiresSignIn:response]) {
      reject(@"MAIL_HTTP_401", @"The mail session has expired", nil);
      return;
    }
    if (status < 200 || status >= 300) {
      reject([NSString stringWithFormat:@"MAIL_HTTP_%ld", (long)status], @"Mail server returned an error", nil);
      return;
    }
    NSString *html = data.length <= 2 * 1024 * 1024
      ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
    if (html) resolve(html);
    else reject(@"MAIL_RESPONSE", @"Invalid mail response", nil);
  }] resume];
}

- (NSURL *)previewDirectory
{
  NSURL *caches = [NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory
                                                     inDomains:NSUserDomainMask].firstObject;
  return [caches URLByAppendingPathComponent:@"mail-preview" isDirectory:YES];
}

- (void)clearPreview
{
  ++self.attachmentGeneration;
  [self.attachmentTask cancel];
  self.attachmentTask = nil;
  [NSFileManager.defaultManager removeItemAtURL:[self previewDirectory] error:NULL];
}

- (void)URLSession:(NSURLSession *)session
      downloadTask:(NSURLSessionDownloadTask *)task
      didWriteData:(int64_t)bytesWritten
 totalBytesWritten:(int64_t)totalBytesWritten
 totalBytesExpectedToWrite:(int64_t)totalBytesExpectedToWrite
{
  int64_t limit = [task.taskDescription isEqualToString:@"offline"] ? MailOfflineAttachmentLimit - 1
    : [task.taskDescription isEqualToString:@"text"] ? MailTextLimit : MailAttachmentLimit;
  if (totalBytesWritten > limit || totalBytesExpectedToWrite > limit) {
    task.taskDescription = @"oversize";
    [task cancel];
  }
}

- (void)URLSession:(NSURLSession *)session
      downloadTask:(NSURLSessionDownloadTask *)task
didFinishDownloadingToURL:(NSURL *)location
{
  dispatch_sync(self.methodQueue, ^{
    if (task != self.offlineTask) return;
    NSURLResponse *response = task.response;
    NSNumber *size = nil;
    [location getResourceValue:&size forKey:NSURLFileSizeKey error:NULL];
    if (!size || size.unsignedLongLongValue >= MailOfflineAttachmentLimit ||
        ![response isKindOfClass:NSHTTPURLResponse.class] || ((NSHTTPURLResponse *)response).statusCode != 200) {
      [self finishOfflineDownload:@"MAIL_RESPONSE"];
      return;
    }
    NSData *bytes = [NSData dataWithContentsOfURL:location options:NSDataReadingMappedIfSafe error:NULL];
    NSURL *file = [self offlineFileForPath:self.offlineTaskPath];
    BOOL saved = bytes && bytes.length < MailOfflineAttachmentLimit && [self writeOfflineData:bytes toURL:file];
    [self finishOfflineDownload:saved ? nil : @"MAIL_STORAGE"];
  });
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error
{
  if (!error) return;
  dispatch_async(self.methodQueue, ^{
    if (task == self.offlineTask) [self finishOfflineDownload:@"MAIL_NETWORK"];
  });
}

- (NSDictionary *)attachmentAt:(NSURL *)location response:(NSURLResponse *)response
                            kind:(NSString *)kind encoding:(NSString *)hint cached:(BOOL)cached
{
  NSString *mime = response.MIMEType.lowercaseString;
  BOOL isPdf = [kind isEqualToString:@"pdf"];
  BOOL isText = [kind isEqualToString:@"text"];
  BOOL matchesKind = isPdf ? [mime isEqualToString:@"application/pdf"]
    : isText ? [mime isEqualToString:@"text/plain"]
    : [mime isEqualToString:@"image/png"] || [mime isEqualToString:@"image/jpeg"];
  if (mime.length && !matchesKind && ![mime isEqualToString:@"application/octet-stream"]) return nil;

  if (isText) {
    NSNumber *size = nil;
    if (![location getResourceValue:&size forKey:NSURLFileSizeKey error:NULL] || size.unsignedLongLongValue > MailTextLimit) return nil;
    NSData *data = [NSData dataWithContentsOfURL:location];
    if (!data) return nil;
    NSStringEncoding windows1251 = CFStringConvertEncodingToNSStringEncoding(kCFStringEncodingWindowsCyrillic);
    NSStringEncoding encoding = NSUTF8StringEncoding;
    BOOL hasBOM = data.length >= 3 && memcmp(data.bytes, "\xef\xbb\xbf", 3) == 0;
    BOOL explicitEncoding = hasBOM || [hint isEqualToString:@"windows-1251"];
    if (!hasBOM && [hint isEqualToString:@"windows-1251"]) encoding = windows1251;
    else if (!hasBOM && response.textEncodingName.length) {
      CFStringEncoding charset = CFStringConvertIANACharSetNameToEncoding((__bridge CFStringRef)response.textEncodingName);
      if (charset != kCFStringEncodingInvalidId) {
        encoding = CFStringConvertEncodingToNSStringEncoding(charset);
        explicitEncoding = YES;
      }
    }
    NSString *text = [[NSString alloc] initWithData:data encoding:encoding];
    if (!text && !explicitEncoding) text = [[NSString alloc] initWithData:data encoding:windows1251];
    const unichar zero = 0;
    if (!text || [text rangeOfString:[NSString stringWithCharacters:&zero length:1]].location != NSNotFound) return nil;
    if ([text hasPrefix:@"\uFEFF"]) text = [text substringFromIndex:1];
    return @{@"kind": @"text", @"text": text};
  }

  NSString *extension;
  NSMutableDictionary *preview = [@{@"kind": kind} mutableCopy];
  if (isPdf) {
    NSFileHandle *handle = [NSFileHandle fileHandleForReadingFromURL:location error:NULL];
    NSData *signature = [handle readDataUpToLength:5 error:NULL];
    [handle closeAndReturnError:NULL];
    if (signature.length != 5 || memcmp(signature.bytes, "%PDF-", 5) != 0) return nil;
    extension = @"pdf";
  } else {
    CGImageSourceRef image = CGImageSourceCreateWithURL((__bridge CFURLRef)location, NULL);
    if (!image) return nil;
    NSString *type = (__bridge NSString *)CGImageSourceGetType(image);
    NSDictionary *properties = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(image, 0, NULL));
    NSString *imageExtension = [type isEqualToString:@"public.png"] ? @"png"
      : [type isEqualToString:@"public.jpeg"] ? @"jpg" : nil;
    CFRelease(image);
    NSNumber *width = properties[(__bridge NSString *)kCGImagePropertyPixelWidth];
    NSNumber *height = properties[(__bridge NSString *)kCGImagePropertyPixelHeight];
    if (!imageExtension || width.doubleValue <= 0 || height.doubleValue <= 0 ||
        width.doubleValue * height.doubleValue > 12000000) return nil;
    extension = imageExtension;
    preview[@"width"] = width;
    preview[@"height"] = height;
  }

  NSFileManager *files = NSFileManager.defaultManager;
  NSURL *directory = [self previewDirectory];
  if (![files createDirectoryAtURL:directory withIntermediateDirectories:YES attributes:nil error:NULL]) return nil;
  NSString *name = [NSUUID.UUID.UUIDString stringByAppendingPathExtension:extension];
  NSURL *destination = [directory URLByAppendingPathComponent:name];
  BOOL copied = cached ? [files copyItemAtURL:location toURL:destination error:NULL]
    : [files moveItemAtURL:location toURL:destination error:NULL];
  if (!copied) return nil;
  preview[@"uri"] = destination.absoluteString;
  return preview;
}

- (NSURLRequest *)attachmentRequest:(NSString *)path
{
  if (!self.session || ![path hasPrefix:@"/owa/attachment.ashx?"] || path.length > 8192) return nil;
  NSMutableURLRequest *request = [[self requestForPath:path] mutableCopy];
  [request setValue:[MailOrigin stringByAppendingString:@"/owa/"] forHTTPHeaderField:@"Referer"];
  return request;
}

RCT_EXPORT_METHOD(cacheOfflineAttachment:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURLRequest *request = [self attachmentRequest:path];
  if (!request || ![self.offlinePaths containsObject:path] || self.offlineTask) {
    reject(@"MAIL_REQUEST", @"Offline attachment unavailable", nil);
    return;
  }
  self.offlineTaskPath = path;
  self.offlineResolve = resolve;
  self.offlineReject = reject;
  // Use the delegate so large downloads can be cancelled before the complete file arrives.
  self.offlineTask = [self.session downloadTaskWithRequest:request];
  self.offlineTask.taskDescription = @"offline";
  [self.offlineTask resume];
}

- (void)downloadAttachment:(NSString *)path kind:(NSString *)kind
                 receive:(void (^)(NSURL *, NSURLResponse *))receive reject:(RCTPromiseRejectBlock)reject
{
  NSURLRequest *request = [self attachmentRequest:path];
  if (!request) {
    reject(@"MAIL_REQUEST", @"Invalid attachment request", nil);
    return;
  }

  [self clearPreview];
  NSUInteger generation = self.attachmentGeneration;
  self.attachmentTask = [self.session downloadTaskWithRequest:request
    completionHandler:^(NSURL *location, NSURLResponse *response, NSError *error) {
      dispatch_sync(self.methodQueue, ^{
        if (generation != self.attachmentGeneration) {
          reject(@"MAIL_REQUEST", @"Attachment request was cancelled", nil);
          return;
        }
        BOOL oversize = [self.attachmentTask.taskDescription isEqualToString:@"oversize"];
        self.attachmentTask = nil;
        if ([self requiresSignIn:response]) {
          reject(@"MAIL_HTTP_401", @"The mail session has expired", nil);
          return;
        }
        NSNumber *size = nil;
        [location getResourceValue:&size forKey:NSURLFileSizeKey error:NULL];
        NSUInteger limit = [kind isEqualToString:@"text"] ? MailTextLimit : MailAttachmentLimit;
        if (oversize || size.unsignedLongLongValue > limit) {
          reject(@"MAIL_ATTACHMENT_SIZE", @"Attachment is too large to preview", nil);
          return;
        }
        if (error || !size || ![response isKindOfClass:NSHTTPURLResponse.class] ||
            ((NSHTTPURLResponse *)response).statusCode != 200) {
          reject(@"MAIL_NETWORK", @"Attachment unavailable", nil);
          return;
        }
        receive(location, response);
      });
    }];
  self.attachmentTask.taskDescription = kind;
  [self.attachmentTask resume];
}

RCT_EXPORT_METHOD(previewAttachment:(NSString *)path kind:(NSString *)kind encoding:(NSString *)encoding
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  if (![@[@"image", @"pdf", @"text"] containsObject:kind]) {
    reject(@"MAIL_REQUEST", @"Invalid attachment type", nil);
    return;
  }
  [self downloadAttachment:path kind:kind receive:^(NSURL *location, NSURLResponse *response) {
    NSDictionary *preview = [self attachmentAt:location response:response kind:kind encoding:encoding cached:NO];
    if (preview) resolve(preview);
    else reject(@"MAIL_RESPONSE", @"Invalid attachment", nil);
  } reject:reject];
}

RCT_EXPORT_METHOD(previewOfflineAttachment:(NSString *)path kind:(NSString *)kind encoding:(NSString *)encoding
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self clearPreview];
  if (![@[@"image", @"pdf", @"text"] containsObject:kind]) {
    reject(@"MAIL_REQUEST", @"Invalid attachment type", nil);
    return;
  }
  NSURL *file = [self offlineFileForPath:path];
  NSNumber *size = nil;
  [file getResourceValue:&size forKey:NSURLFileSizeKey error:NULL];
  if ([kind isEqualToString:@"text"] && size.unsignedLongLongValue > MailTextLimit) {
    reject(@"MAIL_ATTACHMENT_SIZE", @"Attachment is too large to preview", nil);
    return;
  }
  NSDictionary *preview = size ? [self attachmentAt:file response:nil kind:kind encoding:encoding cached:YES] : nil;
  if (preview) resolve(preview);
  else reject(@"MAIL_RESPONSE", @"Offline attachment unavailable", nil);
}

RCT_EXPORT_METHOD(openAttachmentInApp:(NSString *)path name:(NSString *)name
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self downloadAttachment:path kind:@"external" receive:^(NSURL *location, NSURLResponse *response) {
    [self presentAttachment:location name:name cached:NO resolve:resolve reject:reject];
  } reject:reject];
}

RCT_EXPORT_METHOD(openOfflineAttachmentInApp:(NSString *)path name:(NSString *)name
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self presentAttachment:[self offlineFileForPath:path] name:name cached:YES resolve:resolve reject:reject];
}

- (void)presentAttachment:(NSURL *)location name:(NSString *)name cached:(BOOL)cached
                  resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  NSFileManager *files = NSFileManager.defaultManager;
  NSURL *cache = [files URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  NSURL *parent = [cache URLByAppendingPathComponent:@"mail-open-in" isDirectory:YES];
  NSDate *cutoff = [NSDate dateWithTimeIntervalSinceNow:-24 * 60 * 60];
  for (NSURL *entry in [files contentsOfDirectoryAtURL:parent includingPropertiesForKeys:@[NSURLCreationDateKey]
                                              options:0 error:NULL]) {
    NSDate *created = nil;
    [entry getResourceValue:&created forKey:NSURLCreationDateKey error:NULL];
    if (created && [created compare:cutoff] == NSOrderedAscending) [files removeItemAtURL:entry error:NULL];
  }
  NSMutableCharacterSet *unsafe = [NSCharacterSet.controlCharacterSet mutableCopy];
  [unsafe addCharactersInString:@"/\\:"];
  NSString *safeName = [[name componentsSeparatedByCharactersInSet:unsafe] componentsJoinedByString:@"_"];
  NSMutableCharacterSet *nameEdges = [NSCharacterSet.whitespaceAndNewlineCharacterSet mutableCopy];
  [nameEdges addCharactersInString:@"."];
  safeName = [safeName stringByTrimmingCharactersInSet:nameEdges];
  if (safeName.length > 70) {
    safeName = [safeName substringWithRange:[safeName rangeOfComposedCharacterSequencesForRange:
      NSMakeRange(safeName.length - 70, 70)]];
  }
  NSURL *directory = [parent URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
  NSURL *file = [directory URLByAppendingPathComponent:safeName.length ? safeName : @"attachment"];
  BOOL ready = [files createDirectoryAtURL:directory withIntermediateDirectories:YES attributes:nil error:NULL];
  BOOL copied = ready && (cached ? [files copyItemAtURL:location toURL:file error:NULL]
    : [files moveItemAtURL:location toURL:file error:NULL]);
  if (!copied) {
    [files removeItemAtURL:directory error:NULL];
    reject(@"MAIL_RESPONSE", @"Unable to prepare the attachment", nil);
    return;
  }
  dispatch_async(dispatch_get_main_queue(), ^{
    UIView *view = RCTPresentedViewController().view;
    UIDocumentInteractionController *interaction = [UIDocumentInteractionController interactionControllerWithURL:file];
    self.attachmentInteraction = interaction;
    CGRect anchor = CGRectMake(CGRectGetMidX(view.bounds), CGRectGetMidY(view.bounds), 1, 1);
    if (view.window && [interaction presentOpenInMenuFromRect:anchor inView:view animated:YES]) {
      resolve(nil);
    } else {
      self.attachmentInteraction = nil;
      dispatch_async(self.methodQueue, ^{ [files removeItemAtURL:directory error:NULL]; });
      reject(@"MAIL_OPEN_IN", @"No application can open the attachment", nil);
    }
  });
}

RCT_EXPORT_METHOD(releaseAttachment:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self clearPreview];
  resolve(nil);
}

RCT_EXPORT_METHOD(open:(NSString *)form
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  if (self.session) {
    reject(@"MAIL_BUSY", @"A mail session is already active", nil);
    return;
  }
  [self clearPreview];
  NSURLSessionConfiguration *config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
  config.timeoutIntervalForRequest = 15;
  config.timeoutIntervalForResource = 15;
  config.URLCache = nil;
  config.URLCredentialStorage = nil;
  NSURLSession *candidate = [NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:nil];
  self.session = candidate;
  NSMutableURLRequest *logon = [[self requestForPath:@"/CookieAuth.dll?Logon"] mutableCopy];
  logon.HTTPMethod = @"POST";
  logon.HTTPBody = [form dataUsingEncoding:NSUTF8StringEncoding];
  [logon setValue:@"application/x-www-form-urlencoded; charset=UTF-8" forHTTPHeaderField:@"Content-Type"];
  [logon setValue:MailOrigin forHTTPHeaderField:@"Origin"];
  [logon setValue:MailLogonPage forHTTPHeaderField:@"Referer"];
  [logon setValue:@"PBack=0" forHTTPHeaderField:@"Cookie"];
  [[candidate dataTaskWithRequest:logon completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
    dispatch_async(self.methodQueue, ^{
      if (self.session != candidate || error || ![response isKindOfClass:NSHTTPURLResponse.class]) {
        reject(@"MAIL_NETWORK", @"Mail server unavailable", nil);
        return;
      }
      NSHTTPURLResponse *http = (NSHTTPURLResponse *)response;
      NSURL *target = [self redirectTarget:http];
      if (![target.path isEqualToString:@"/owa"] && ![target.path isEqualToString:@"/owa/"]) {
        NSInteger code = [self isLogonPage:target] ? 401 : http.statusCode;
        reject([NSString stringWithFormat:@"MAIL_HTTP_%ld", (long)code], @"Mail server returned an error", nil);
        return;
      }
      [self read:@"/owa/" resolve:resolve reject:reject];
    });
  }] resume];
}

RCT_EXPORT_METHOD(get:(NSString *)path resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  if (!self.session || (![path isEqualToString:@"/owa/"] && ![path hasPrefix:@"/owa/?"])) {
    reject(@"MAIL_REQUEST", @"Invalid mail request", nil);
    return;
  }
  [self read:path resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(markUnread:(NSString *)path form:(NSString *)form
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURLSession *session = self.session;
  if (!session || ![path hasPrefix:@"/owa/?ae=Folder&"]) {
    reject(@"MAIL_REQUEST", @"Invalid mail request", nil);
    return;
  }
  NSURLRequest *request = [self postForm:form path:path referer:path];
  if (!request) {
    reject(@"MAIL_REQUEST", @"Invalid mail request", nil);
    return;
  }
  [[session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
    dispatch_async(self.methodQueue, ^{
      if (self.session != session || error || ![response isKindOfClass:NSHTTPURLResponse.class]) {
        reject(@"MAIL_NETWORK", @"Mail server unavailable", nil);
        return;
      }
      NSHTTPURLResponse *http = (NSHTTPURLResponse *)response;
      if ([self requiresSignIn:http]) {
        reject(@"MAIL_HTTP_401", @"The mail session has expired", nil);
        return;
      }
      if ([[self redirectTarget:http].path isEqualToString:@"/owa/"]) {
        [self read:path resolve:resolve reject:reject];
        return;
      }
      NSString *html = http.statusCode == 200 && data.length <= 2 * 1024 * 1024
        ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
      if (html) resolve(html);
      else reject(@"MAIL_RESPONSE", @"Invalid mail response", nil);
    });
  }] resume];
}

- (void)messageAction:(NSURLRequest *)request resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  NSURLSession *session = self.session;
  if (!session || !request) {
    reject(@"MAIL_REQUEST", @"Invalid mail request", nil);
    return;
  }
  [[session dataTaskWithRequest:request completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
    dispatch_async(self.methodQueue, ^{
      if (self.session != session || error || ![response isKindOfClass:NSHTTPURLResponse.class]) {
        reject(@"MAIL_NETWORK", @"Mail server unavailable", nil);
        return;
      }
      NSHTTPURLResponse *http = (NSHTTPURLResponse *)response;
      if ([self requiresSignIn:http]) {
        reject(@"MAIL_HTTP_401", @"The mail session has expired", nil);
        return;
      }
      NSURL *target = [self redirectTarget:http];
      if (target) {
        resolve(@{@"redirect": target.absoluteString});
        return;
      }
      NSString *html = http.statusCode == 200 && data.length <= 2 * 1024 * 1024
        ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
      if (html) resolve(@{@"html": html});
      else reject(@"MAIL_RESPONSE", @"Invalid mail response", nil);
    });
  }] resume];
}

RCT_EXPORT_METHOD(sendMessage:(NSString *)form resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self messageAction:[self postForm:form path:MailSendPath referer:@"/owa/"] resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(prepareReply:(NSString *)path resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  if ([path rangeOfString:@"^/owa/\\?ae=PreFormAction&t=IPM\\.Note&a=Reply&id=[a-zA-Z0-9._~%!-]+$"
                   options:NSRegularExpressionSearch].location == NSNotFound) {
    reject(@"MAIL_REQUEST", @"Invalid reply request", nil);
    return;
  }
  [self messageAction:[self requestForPath:path] resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(close:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self clearPreview];
  [self cancelOfflineDownload];
  NSURLSession *session = self.session;
  if (!session) {
    resolve(@YES);
    return;
  }
  NSMutableURLRequest *logoff = [[self requestForPath:@"/owa/logoff.owa"] mutableCopy];
  [logoff setValue:[MailOrigin stringByAppendingString:@"/owa/"] forHTTPHeaderField:@"Referer"];
  NSURLRequest *inbox = [self requestForPath:@"/owa/"];
  self.session = nil;
  [session getAllTasksWithCompletionHandler:^(NSArray<NSURLSessionTask *> *tasks) {
    for (NSURLSessionTask *task in tasks) [task cancel];
    [[session dataTaskWithRequest:logoff completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
      if (!error && [response isKindOfClass:NSHTTPURLResponse.class] &&
          ((NSHTTPURLResponse *)response).statusCode == 200) {
        [[session dataTaskWithRequest:inbox completionHandler:^(NSData *body, NSURLResponse *check, NSError *checkError) {
          [session finishTasksAndInvalidate];
          resolve(@(!checkError && [self requiresSignIn:check]));
        }] resume];
      } else {
        [session finishTasksAndInvalidate];
        resolve(@(!error && [self requiresSignIn:response]));
      }
    }] resume];
  }];
}

@end
