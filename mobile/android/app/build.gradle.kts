import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// The release key's location and passwords, in mobile/android/key.properties
// (git-ignored; key.properties.example shows its shape). Android installs an
// update only over an app signed with the same key, so keep the keystore and
// its password backed up: losing them means no more updates.
val releaseKey = Properties().apply {
    val file = rootProject.file("key.properties")
    if (file.exists()) FileInputStream(file).use { load(it) }
}
val hasReleaseKey = releaseKey.getProperty("storeFile") != null

android {
    namespace = "com.rzcodes.nota"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.rzcodes.nota"
        // Android 7.0: the floor of ONNX Runtime 1.28, record_android, audio_session and shared_preferences_android.
        minSdk = 24
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (hasReleaseKey) {
            create("release") {
                storeFile = file(releaseKey.getProperty("storeFile"))
                storePassword = releaseKey.getProperty("storePassword")
                keyAlias = releaseKey.getProperty("keyAlias")
                keyPassword = releaseKey.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            // Without key.properties, release builds fall back to the debug key so
            // `flutter run --release` works on any machine; such an APK can't update
            // a published one, so never ship it. Flutter shrinks release code with R8;
            // proguard-rules.pro keeps ONNX Runtime's JNI classes.
            signingConfig = signingConfigs.getByName(if (hasReleaseKey) "release" else "debug")
            if (!hasReleaseKey) {
                logger.warn("Nota: no mobile/android/key.properties, so this release build is signed with the debug key.")
            }
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

dependencies {
    // Unit tests for the floating mic's Kotlin (src/test).
    testImplementation("junit:junit:4.13.2")
}
