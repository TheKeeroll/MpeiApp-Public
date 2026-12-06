package com.mpeiapp

import android.app.Application
import android.os.Process
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

    override val reactHost: ReactHost by lazy {
        getDefaultReactHost(
            context = applicationContext,
            packageList = PackageList(this).packages.apply {
                add(SharedStoragePackager())
                add(DeviceArchitecturePackage())
                add(DeviceMemoryPackage())
                add(MailTransportPackage())
                add(SystemPalettePackage())
                add(StoreReviewPackage())
            },
        )
    }

    override fun onCreate() {
        super.onCreate()
        if (Process.isApplicationUid(Process.myUid())) {
            ReactNativeInitializer.load(this)
        }
    }
}
