import { Route, Routes, Link, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import Products from './pages/Products';
import ProductDetail from './pages/ProductDetail';
import Item from './pages/Item';
import { ReturnDetail, ReturnForm, ReturnsList } from './pages/Returns';
import Seller from './pages/Seller';
import Report from './pages/Report';
import Assistant from './pages/Assistant';
import { Admin } from './pages/Dashboards';
import SellerCenter from './pages/SellerCenter';
import { Auth, Budget, Cart, Checkout, OrderDetail, Orders, RequireAuth } from './pages/Shop';
import { Empty, Spinner } from './components/ui';
import { useApp, roleHome } from './lib/store';

/** Shopping area: guests and buyers only. Seller/admin accounts are sent to their own workspace (they cannot buy). */
function Shopper({ children }: { children: JSX.Element }) {
  const { user, loading } = useApp();
  if (loading) return <Spinner />;
  if (user && user.role !== 'buyer') return <Navigate to={roleHome(user.role)} replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Shopper><Home /></Shopper>} />
        <Route path="products" element={<Shopper><Products /></Shopper>} />
        <Route path="products/:id" element={<Shopper><ProductDetail /></Shopper>} />
        <Route path="item/:id" element={<Shopper><Item /></Shopper>} />
        <Route path="sellers/:id" element={<Shopper><Seller /></Shopper>} />
        <Route path="reports/:id" element={<Shopper><Report /></Shopper>} />
        <Route path="assistant" element={<Shopper><Assistant /></Shopper>} />
        <Route path="login" element={<Auth mode="login" />} />
        <Route path="register" element={<Auth mode="register" />} />
        <Route path="cart" element={<RequireAuth roles={['buyer']}><Cart /></RequireAuth>} />
        <Route path="checkout" element={<RequireAuth roles={['buyer']}><Checkout /></RequireAuth>} />
        <Route path="orders" element={<RequireAuth roles={['buyer']}><Orders /></RequireAuth>} />
        <Route path="orders/:id" element={<RequireAuth roles={['buyer']}><OrderDetail /></RequireAuth>} />
        <Route path="returns" element={<RequireAuth roles={['buyer']}><ReturnsList /></RequireAuth>} />
        <Route path="returns/:id" element={<RequireAuth roles={['buyer']}><ReturnDetail /></RequireAuth>} />
        <Route path="orders/:id/return" element={<RequireAuth roles={['buyer']}><ReturnForm /></RequireAuth>} />
        <Route path="budget" element={<RequireAuth roles={['buyer']}><Budget /></RequireAuth>} />
        <Route path="seller" element={<RequireAuth roles={['seller']}><SellerCenter /></RequireAuth>} />
        <Route path="admin" element={<RequireAuth roles={['admin']}><Admin /></RequireAuth>} />
        <Route path="*" element={<Empty title="Không tìm thấy trang"><Link className="btn-primary mt-3" to="/">Về trang chủ</Link></Empty>} />
      </Route>
    </Routes>
  );
}
