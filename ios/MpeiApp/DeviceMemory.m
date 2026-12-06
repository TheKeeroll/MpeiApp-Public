#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>

@interface MpeiDeviceMemory : NSObject <RCTBridgeModule>
@end

@implementation MpeiDeviceMemory

RCT_EXPORT_MODULE(MpeiDeviceMemory);

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

- (NSDictionary *)constantsToExport {
  return @{@"totalMemory": @([NSProcessInfo processInfo].physicalMemory)};
}

@end
