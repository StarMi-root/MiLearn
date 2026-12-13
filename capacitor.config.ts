import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.starmi.milearn',
  appName: 'MiLearn',
  webDir: 'dist',
  // Load the live MiLearn deployment so login, cloud sync and AI use the
  // same origin as the backend. Web updates then apply without reinstalling.
  server: {
    url: 'https://milearn.starmi.cc.cd',
    cleartext: false,
  },
  android: {
    adjustMarginsForEdgeToEdge: 'auto',
  },
};

export default config;
