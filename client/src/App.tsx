import { Route, Routes, Link } from 'react-router-dom';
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
import { Empty } from './components/ui';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="products" element={<Products />} />
        <Route path="products/:id" element={<ProductDetail />} />
        <Route path="item/:id" element={<Item />} />
        <Route path="sellers/:id" element={<Seller />} />
        <Route path="reports/:id" element={<Report />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="login" element={<Auth mode="login" />} />
        <Route path="register" element={<Auth mode="register" />} />
        <Route path="cart" element={<RequireAuth><Cart /></RequireAuth>} />
        <Route path="checkout" element={<RequireAuth><Checkout /></RequireAuth>} />
        <Route path="orders" element={<RequireAuth><Orders /></RequireAuth>} />
        <Route path="orders/:id" element={<RequireAuth><OrderDetail /></RequireAuth>} />
        <Route path="returns" element={<RequireAuth><ReturnsList /></RequireAuth>} />
        <Route path="returns/:id" element={<RequireAuth><ReturnDetail /></RequireAuth>} />
        <Route path="orders/:id/return" element={<RequireAuth><ReturnForm /></RequireAuth>} />
        <Route path="budget" element={<RequireAuth><Budget /></RequireAuth>} />
        <Route path="seller" element={<RequireAuth roles={['seller', 'admin']}><SellerCenter /></RequireAuth>} />
        <Route path="admin" element={<RequireAuth roles={['admin']}><Admin /></RequireAuth>} />
        <Route path="*" element={<Empty title="Không tìm thấy trang"><Link className="btn-primary mt-3" to="/">Về trang chủ</Link></Empty>} />
      </Route>
    </Routes>
  );
}
