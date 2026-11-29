'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Header from '../../components/ui/Header';
import PTBottomNavBar from '../../components/navigation/PTBottomNavBar';
import AccessDenied from '../../components/ui/AccessDenied';
import PtPendingApproval from '../../components/ui/PtPendingApproval';
import { useCurrentUser } from '../../hooks/swr';
import { performLogout } from '../../utils/logout';
import type { PTBottomNavBarProps } from '../../interface';

const resolvePtActiveTab = (pathname: string): PTBottomNavBarProps['activeTab'] => {
  if (pathname.startsWith('/pt/schedule')) return 'schedule';
  if (pathname.startsWith('/pt/students')) return 'students';
  if (pathname.startsWith('/pt/profile')) return 'profile';
  return 'home';
};

/** Persistent client shell for all `/pt/**` routes with shared Header, PTBottomNavBar, and role gates. */
const PtLayout = ({ children }: { children: React.ReactNode }) => {
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const { data: userData, isLoading: userLoading } = useCurrentUser();

  useEffect(() => {
    setMounted(true);
    const token = localStorage.getItem('jwt_token');
    if (!token) {
      window.location.href = '/login';
    }
  }, []);

  const handleLogout = () => {
    performLogout();
  };

  const activeTab = resolvePtActiveTab(pathname);

  if (!mounted || (userLoading && !userData)) {
    return (
      <div className="min-h-screen bg-background pb-28 sm:pb-32 text-on-surface">
        <Header userData={null} onLogout={handleLogout} />
        {children}
        <PTBottomNavBar activeTab={activeTab} />
      </div>
    );
  }

  if (userData && userData.role !== 'PT') {
    return (
      <AccessDenied
        requiredRole="PT"
        currentUser={userData}
        onLogout={handleLogout}
        title="Không Có Quyền Huấn Luyện Viên"
        message="Khu vực này dành riêng cho Huấn luyện viên (PT) quản lý học viên và giáo án. Tài khoản của bạn không có quyền truy cập."
      />
    );
  }

  if (userData && userData.role === 'PT' && userData.isApprovedPt === false) {
    return <PtPendingApproval currentUser={userData} onLogout={handleLogout} />;
  }

  return (
    <div className="min-h-screen bg-background pb-28 sm:pb-32 text-on-surface">
      <Header userData={userData} onLogout={handleLogout} />
      {children}
      <PTBottomNavBar activeTab={activeTab} />
    </div>
  );
};

export default PtLayout;
