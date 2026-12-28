import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Store } from 'lucide-react';
import { useApp } from './context/AppContext';
import type { Role } from './types';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';
import { ProductsPage } from './pages/Products';
import { CategoriesPage } from './pages/Categories';
import { ScannerPage } from './pages/Scanner';
import { PosPage } from './pages/POS';
import { InventoryPage } from './pages/Inventory';
import { CustomersPage } from './pages/Customers';
import { EmployeesPage } from './pages/Employees';
import { ExpensesPage } from './pages/Expenses';
import { PaymentsPage } from './pages/Payments';
import { ReportsPage } from './pages/Reports';
import { SettingsPage } from './pages/Settings';
import { MySalesPage } from './pages/MySales';
import { BranchesPage } from './pages/Branches';
import { AuditPage } from './pages/Audit';

function Splash() {
  return (
    <div className="splash">
      <div className="splash-logo"><Store size={34} /></div>
      <strong>UNIVERSAL DO'KON MENEJERI</strong>
      <span>Yuklanmoqda...</span>
      <div className="splash-bar"><div /></div>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { ready, user } = useApp();
  if (!ready) return <Splash />;
  if (!user) return <LoginPage />;
  return <>{children}</>;
}

function AllowRoles({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useApp();
  if (!user || !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="categories" element={<AllowRoles roles={['admin']}><CategoriesPage /></AllowRoles>} />
        <Route path="scanner" element={<ScannerPage />} />
        <Route path="pos" element={<AllowRoles roles={['admin', 'cashier']}><PosPage /></AllowRoles>} />
        <Route path="inventory" element={<AllowRoles roles={['admin', 'storekeeper']}><InventoryPage /></AllowRoles>} />
        <Route path="customers" element={<AllowRoles roles={['admin', 'cashier']}><CustomersPage /></AllowRoles>} />
        <Route path="employees" element={<AllowRoles roles={['admin']}><EmployeesPage /></AllowRoles>} />
        <Route path="expenses" element={<AllowRoles roles={['admin']}><ExpensesPage /></AllowRoles>} />
        <Route path="payments" element={<AllowRoles roles={['admin']}><PaymentsPage /></AllowRoles>} />
        <Route path="reports" element={<AllowRoles roles={['admin']}><ReportsPage /></AllowRoles>} />
        <Route path="branches" element={<AllowRoles roles={['admin']}><BranchesPage /></AllowRoles>} />
        <Route path="audit" element={<AllowRoles roles={['admin']}><AuditPage /></AllowRoles>} />
        <Route path="settings" element={<AllowRoles roles={['admin']}><SettingsPage /></AllowRoles>} />
        <Route path="my-sales" element={<AllowRoles roles={['admin', 'cashier']}><MySalesPage /></AllowRoles>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
