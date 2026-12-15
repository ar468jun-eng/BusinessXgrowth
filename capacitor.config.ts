import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.businesswages.app',
  appName: 'Business & Wages',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
