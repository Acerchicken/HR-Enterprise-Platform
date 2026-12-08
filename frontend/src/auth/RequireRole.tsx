import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { Role } from '../api/client';
import { Skeleton } from '../components/ui';
import { useShell } from '../components/shell';

/**
 * Chặn ở giao diện các trang chỉ dành cho HR hoặc ADMIN: người không có vai trò được về trang chủ thay vì thấy khung trang
 * rồi gặp lỗi 403. Đây chỉ là trải nghiệm; quyền thật vẫn do backend kiểm tra ở từng API.
 * Lỗi tải `GET /me` thì vẫn render trang để trang tự báo lỗi, không chuyển hướng nhầm.
 */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me, meError } = useShell();
  if (meError) return <>{children}</>;
  if (!me) return <Skeleton lines={4} />;
  if (!roles.some((r) => me.roles.includes(r))) return <Navigate to="/" replace />;
  return <>{children}</>;
}
