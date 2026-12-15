import { Navigate, Route, Routes } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { LoadingState } from './components/StateViews';
import { ToastProvider } from './context/ToastContext';
import { UserProvider, useCurrentUser } from './context/UserContext';
import { ActivityPage } from './pages/ActivityPage';
import { BillDetailPage } from './pages/BillDetailPage';
import { BillsPage } from './pages/BillsPage';
import { NewBillPage } from './pages/NewBillPage';
import { ProductsPage } from './pages/ProductsPage';
import { SelectUserPage } from './pages/SelectUserPage';

function AppRoutes() {
  const { currentUser, checkingUser } = useCurrentUser();

  if (checkingUser) {
    return (
      <div className="gate-shell">
        <div className="gate-container">
          <LoadingState variant="cards" rows={2} />
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <SelectUserPage />;
  }

  return (
    <div className="app-shell">
      <Navbar />
      <main className="main-content">
        <Routes>
          <Route path="/" element={<Navigate to="/products" replace />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/new-bill" element={<NewBillPage />} />
          <Route path="/bills" element={<BillsPage />} />
          <Route path="/bills/:id" element={<BillDetailPage />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="*" element={<Navigate to="/products" replace />} />
        </Routes>
      </main>
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <UserProvider>
        <AppRoutes />
      </UserProvider>
    </ToastProvider>
  );
}

export default App;
