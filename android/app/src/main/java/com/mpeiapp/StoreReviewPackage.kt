package com.mpeiapp

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.uimanager.ViewManager

class StoreReviewPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(StoreReviewModule(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}

private class StoreReviewModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "MpeiStoreReview"

    @ReactMethod
    fun openGooglePlay(url: String, promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val activity = reactApplicationContext.currentActivity
            if (activity == null || activity.isFinishing || activity.isDestroyed) {
                promise.resolve(false)
                return@runOnUiThread
            }
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage("com.android.vending")
            try {
                activity.startActivity(intent)
                promise.resolve(true)
            } catch (_: ActivityNotFoundException) {
                promise.resolve(false)
            } catch (_: SecurityException) {
                promise.resolve(false)
            }
        }
    }
}
