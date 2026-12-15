import { AuthProvider } from './providers/AuthProvider';
import AppRouter from './routes/AppRouter';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { OfflineIndicator } from './components/OfflineIndicator';
import { GoogleMapsAlertBanner } from './components/maps/GoogleMapsAlertBanner';

export default function App() {
  return (
    <AuthProvider>
      <GoogleMapsAlertBanner />
      <PWAInstallBanner />
      <OfflineIndicator />
      <AppRouter />
    </AuthProvider>
  );
}
