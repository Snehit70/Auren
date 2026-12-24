import 'react-native-gesture-handler';
import { registerRootComponent } from 'expo';
import { AppRegistry } from 'react-native';
import App from './src/App';
import Share from './src/Share';
import { start } from './src/store';

// Read before the first frame, so it is drawn from what was true when the app was last open. The app and the share
// sheet are two pages of one running app: they share this.
start();
registerRootComponent(App);
AppRegistry.registerComponent('AurenShare', () => Share);
// Left out of a build that doesn't ask for it, with everything only it needs.
if (process.env.EXPO_PUBLIC_DEMO === '1') (require('./src/demo') as typeof import('./src/demo')).demos();
