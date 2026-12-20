plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val syncExtensionAssets by tasks.registering(Copy::class) {
    from("../../redbubble-kit/chrome-extension") {
        include("fillers.js", "xlsx-import.js", "xlsx-export.js")
    }
    into("src/main/assets/extension")
}

tasks.named("preBuild") {
    dependsOn(syncExtensionAssets)
}

android {
    namespace = "com.sutharworks.podstudio"
    compileSdk = 33

    defaultConfig {
        applicationId = "com.sutharworks.podstudio"
        minSdk = 26
        targetSdk = 33
        val ciRun = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1
        versionCode = ciRun + 10
        versionName = "1.4.$ciRun"
    }

    signingConfigs {
        getByName("debug") {
            val ks = file("debug.keystore")
            if (ks.exists()) {
                storeFile = ks
                storePassword = "android"
                keyAlias = "androiddebugkey"
                keyPassword = "android"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        viewBinding = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.10.1")
    implementation("androidx.appcompat:appcompat:1.6.1")
    implementation("com.google.android.material:material:1.9.0")
    implementation("androidx.constraintlayout:constraintlayout:2.1.4")
    implementation("androidx.documentfile:documentfile:1.0.1")
}
