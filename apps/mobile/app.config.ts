// Expo / Native Android & iOS release configuration for GoVyapar
// Configurable applicationId and bundleIdentifier per company deployment.
export default {
  name: 'GoVyapar',
  slug: 'govyapar',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './public/icon.svg',
  userInterfaceStyle: 'light',
  scheme: 'govyapar',
  splash: {
    backgroundColor: '#103D68',
    resizeMode: 'contain',
  },
  ios: {
    supportsTablet: false,
    bundleIdentifier: process.env.GOVYAPAR_IOS_BUNDLE_ID || 'com.govyapar.app',
    infoPlist: {
      NSLocationWhenInUseUsageDescription:
        'GoVyapar records your location only when your company requires it during attendance punch-in or field sessions.',
      NSCameraUsageDescription:
        'GoVyapar uses the camera to attach employee avatars and expense receipts when you choose to take a photo.',
    },
  },
  android: {
    package: process.env.GOVYAPAR_ANDROID_APP_ID || 'com.govyapar.app',
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: '#2264EC',
    },
    permissions: [
      'INTERNET',
      'ACCESS_COARSE_LOCATION',
      'ACCESS_FINE_LOCATION',
      'CAMERA',
    ],
  },
  extra: {
    brand: 'GoVyapar',
    apiUrl: process.env.VITE_API_URL || 'https://api.govyapar.example.com',
  },
};
