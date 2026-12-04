package com.mpeiapp

import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.Locale

class SystemPalettePackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(SystemPaletteModule(context))

    override fun createViewManagers(context: ReactApplicationContext) =
        emptyList<com.facebook.react.uimanager.ViewManager<*, *>>()
}

private class SystemPaletteModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "MpeiSystemPalette"

    @ReactMethod
    fun getColors(dark: Boolean, promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            promise.resolve(null)
            return
        }
        val roles = if (dark) mapOf(
            "background" to android.R.color.system_neutral1_900,
            "primary" to android.R.color.system_neutral1_800,
            "surface" to android.R.color.system_neutral1_700,
            "backdrop" to android.R.color.system_neutral1_800,
            "text" to android.R.color.system_neutral1_50,
            "textUnderline" to android.R.color.system_accent1_100,
        ) else mapOf(
            "background" to android.R.color.system_neutral1_50,
            "primary" to android.R.color.system_neutral1_100,
            "surface" to android.R.color.system_neutral1_10,
            "backdrop" to android.R.color.system_neutral1_10,
            "text" to android.R.color.system_neutral1_900,
            "textUnderline" to android.R.color.system_accent1_700,
        )
        try {
            promise.resolve(Arguments.createMap().apply {
                for ((role, resource) in roles) {
                    putString(role, String.format(Locale.ROOT, "#%06X", context.getColor(resource) and 0xFFFFFF))
                }
            })
        } catch (_: android.content.res.Resources.NotFoundException) {
            promise.resolve(null)
        }
    }
}
