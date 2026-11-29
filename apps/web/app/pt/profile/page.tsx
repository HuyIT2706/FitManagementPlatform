'use client';

import { useState, useEffect } from 'react';
import { toast } from '../../../utils/toast';

import { useCurrentUser, usePtDashboard, usePtCodeQr } from '../../../hooks/swr';
import { performLogout } from '../../../utils/logout';
import PtProfileCard from './components/PtProfileCard';
import PtQrCodeCard from './components/PtQrCodeCard';
import PtProfileSettingsList from './components/PtProfileSettingsList';
import PtProfileLoading from './loading';

const PTProfilePage = () => {
  const [mounted, setMounted] = useState(false);
  const { data: userData, isLoading: userLoading } = useCurrentUser();
  const { data: codeQrData, isLoading: qrLoading } = usePtCodeQr();
  const { data: dashboardData, isLoading: dashLoading } = usePtDashboard();

  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleLogout = (): void => {
    performLogout();
  };

  const handleCopyPtCode = (): void => {
    const code = codeQrData?.ptCode || 'PT-HUY066';
    navigator.clipboard.writeText(code);
    toast.success(`Đã sao chép Mã PT (${code}) vào bộ nhớ tạm!`);
  };

  const loading =
    !mounted ||
    userLoading ||
    !userData ||
    ((qrLoading || dashLoading) && (!codeQrData || !dashboardData));

  if (loading) {
    return <PtProfileLoading />;
  }

  const currentOrigin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://nutricore.id.vn';
  const ptCode = codeQrData?.ptCode || 'PT-HUY066';
  const qrUrl =
    codeQrData?.qrCodeUrl &&
    !codeQrData.qrCodeUrl.includes('fitmanagement.app') &&
    !codeQrData.qrCodeUrl.includes('nutricore.app')
      ? codeQrData.qrCodeUrl
      : `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(
          `${currentOrigin}/invite?code=${ptCode}&pt=${userData?.id || ''}`
        )}`;

  const totalStudents = dashboardData?.totalVipStudents ?? dashboardData?.students?.length ?? 0;
  const completedHours = dashboardData?.completedSessionsCount ?? 0;

  return (
    <main className="max-w-4xl mx-auto px-3 sm:px-4 md:px-container-padding mt-3 sm:mt-4 md:mt-8 space-y-4 sm:space-y-6">
      {/* PT Profile Hero Card */}
      <PtProfileCard
        userData={userData || null}
        totalStudents={totalStudents}
        completedHours={completedHours}
        isEditOpen={isEditProfileOpen}
        setIsEditOpen={setIsEditProfileOpen}
      />

      {/* PT Unique Code & QR Code Card */}
      <PtQrCodeCard ptCode={ptCode} qrUrl={qrUrl} onCopyPtCode={handleCopyPtCode} />

      {/* Account settings */}
      <PtProfileSettingsList
        onLogout={handleLogout}
        onOpenEditProfile={() => setIsEditProfileOpen(true)}
      />
    </main>
  );
};

export default PTProfilePage;
