package com.mpeiapp

import android.app.ActivityManager
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.uimanager.ViewManager

class DeviceMemoryPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(DeviceMemoryModule(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}

private class DeviceMemoryModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "MpeiDeviceMemory"

    override fun getConstants(): Map<String, Any> {
        val manager = context.getSystemService(ActivityManager::class.java) ?: return emptyMap()
        val memory = ActivityManager.MemoryInfo()
        manager.getMemoryInfo(memory)
        val bytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && memory.advertisedMem > 0) {
            memory.advertisedMem
        } else {
            memory.totalMem
        }
        return mapOf("totalMemory" to bytes.toDouble())
    }
}
