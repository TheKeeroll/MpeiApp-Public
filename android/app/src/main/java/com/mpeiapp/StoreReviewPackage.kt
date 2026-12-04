package com.mpeiapp

import android.app.Activity
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.common.LifecycleState
import com.facebook.react.uimanager.ViewManager
import com.google.android.play.core.review.ReviewInfo
import com.google.android.play.core.review.ReviewManager
import com.google.android.play.core.review.ReviewManagerFactory

class StoreReviewPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(StoreReviewModule(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}

private class StoreReviewModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private var preparedReview: Pair<ReviewManager, ReviewInfo>? = null

    override fun getName() = "MpeiStoreReview"

    private fun foregroundActivity(): Activity? = context.currentActivity?.takeIf {
        context.lifecycleState == LifecycleState.RESUMED && it.hasWindowFocus() && !it.isFinishing && !it.isDestroyed
    }

    @ReactMethod
    fun prepareReview(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            preparedReview = null
            if (foregroundActivity() == null) {
                promise.resolve(false)
                return@runOnUiThread
            }
            try {
                val manager = ReviewManagerFactory.create(context.applicationContext)
                manager.requestReviewFlow().addOnCompleteListener { task ->
                    if (task.isSuccessful) preparedReview = manager to task.result
                    promise.resolve(task.isSuccessful)
                }
            } catch (_: RuntimeException) {
                promise.resolve(false)
            }
        }
    }

    @ReactMethod
    fun requestReview(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val prepared = preparedReview
            preparedReview = null
            val activity = foregroundActivity()
            if (prepared == null || activity == null) {
                promise.resolve(false)
                return@runOnUiThread
            }
            val (manager, info) = prepared
            try {
                manager.launchReviewFlow(activity, info).addOnCompleteListener { task ->
                    promise.resolve(task.isSuccessful)
                }
            } catch (_: RuntimeException) {
                promise.resolve(false)
            }
        }
    }
}
