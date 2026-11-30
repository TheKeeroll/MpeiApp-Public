#import <React/RCTBridgeModule.h>

@interface MailTransport : NSObject <RCTBridgeModule, NSURLSessionTaskDelegate>
@property(nonatomic, strong) NSURLSession *session;
@property(nonatomic, copy) NSString *authorization;
@end

@implementation MailTransport
RCT_EXPORT_MODULE(MpeiMailTransport)

+ (BOOL)requiresMainQueueSetup { return NO; }

- (void)URLSession:(NSURLSession *)session
              task:(NSURLSessionTask *)task
willPerformHTTPRedirection:(NSHTTPURLResponse *)response
        newRequest:(NSURLRequest *)request
 completionHandler:(void (^)(NSURLRequest *))completionHandler
{
  completionHandler(nil);
}

- (NSURLSessionDataTask *)taskForPath:(NSString *)path
                         completion:(void (^)(NSData *, NSURLResponse *, NSError *))completion
{
  NSURL *url = [NSURL URLWithString:[@"https://mail.mpei.ru" stringByAppendingString:path]];
  NSMutableURLRequest *request = [NSMutableURLRequest requestWithURL:url];
  [request setValue:self.authorization forHTTPHeaderField:@"Authorization"];
  return [self.session dataTaskWithRequest:request completionHandler:completion];
}

- (void)read:(NSString *)path resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [[self taskForPath:path completion:^(NSData *data, NSURLResponse *response, NSError *error) {
    if (error || ![response isKindOfClass:NSHTTPURLResponse.class]) {
      reject(@"MAIL_NETWORK", @"Mail server unavailable", nil);
      return;
    }
    NSInteger status = ((NSHTTPURLResponse *)response).statusCode;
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

RCT_EXPORT_METHOD(open:(NSString *)login password:(NSString *)password
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  if (self.session) {
    reject(@"MAIL_BUSY", @"A mail session is already active", nil);
    return;
  }
  NSURLSessionConfiguration *config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
  config.timeoutIntervalForRequest = 15;
  config.timeoutIntervalForResource = 15;
  config.URLCache = nil;
  config.URLCredentialStorage = nil;
  NSData *pair = [[NSString stringWithFormat:@"%@:%@", login, password] dataUsingEncoding:NSUTF8StringEncoding];
  self.authorization = [@"Basic " stringByAppendingString:[pair base64EncodedStringWithOptions:0]];
  self.session = [NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:nil];
  [self read:@"/owa/?modurl=0" resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(get:(NSString *)path resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  if (!self.session || ![path hasPrefix:@"/owa/?"]) {
    reject(@"MAIL_REQUEST", @"Invalid mail request", nil);
    return;
  }
  [self read:path resolve:resolve reject:reject];
}

RCT_EXPORT_METHOD(close:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURLSession *session = self.session;
  if (!session) {
    resolve(nil);
    return;
  }
  NSURLSessionDataTask *task = [self taskForPath:@"/owa/logoff.owa"
    completion:^(NSData *data, NSURLResponse *response, NSError *error) {
      [session finishTasksAndInvalidate];
      resolve(nil);
    }];
  self.session = nil;
  self.authorization = nil;
  [task resume];
}

@end
