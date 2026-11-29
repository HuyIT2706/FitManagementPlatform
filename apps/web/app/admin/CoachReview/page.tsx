'use client';

import { useEffect, useRef, useState } from 'react';
import apiClient from '../../../api/axios';
import { toast } from '../../../utils/toast';
import { broadcastSync, subscribeSync } from '../../../utils/realtimeSync';
import { useAdminPtApplications, useAdminStats } from '../../../hooks/swr';
import type {
  AdminPtApplication,
  AdminFilterStatus,
} from '../../../interface';
import CoachReviewHeroStats from './components/CoachReviewHeroStats';
import CoachReviewFilterBar from './components/CoachReviewFilterBar';
import CoachReviewList from './components/CoachReviewList';
import CoachReviewActionModal from './components/CoachReviewActionModal';

const CoachReviewPage = () => {
  const [filterStatus, setFilterStatus] = useState<AdminFilterStatus>('PENDING');
  const [searchTerm, setSearchTerm] = useState('');

  // Rejection/Approval modal state
  const [selectedApp, setSelectedApp] = useState<AdminPtApplication | null>(null);
  const [modalAction, setModalAction] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const hasShownAppsErrorToastRef = useRef(false);

  const { data: stats, mutate: mutateStats } = useAdminStats({
    refreshInterval: 30000,
    onError: (err) => {
      console.error('Error fetching admin stats:', err);
    },
  });

  const {
    data: appsData,
    isLoading: loading,
    mutate: mutateApps,
  } = useAdminPtApplications({
    refreshInterval: 30000,
    onSuccess: () => {
      hasShownAppsErrorToastRef.current = false;
    },
    onError: (err) => {
      console.error('Error fetching PT applications:', err);
      if (!appsData && !hasShownAppsErrorToastRef.current) {
        hasShownAppsErrorToastRef.current = true;
        toast.error('Không thể tải danh sách đơn đăng ký HLV');
      }
    },
  });

  const applications = appsData ?? [];

  useEffect(() => {
    // Instant cross-tab sync listener
    const unsubscribe = subscribeSync((type) => {
      if (type === 'PT_APPLICATION_UPDATED') {
        void mutateStats();
        void mutateApps();
      }
    });

    return () => {
      unsubscribe();
    };
  }, [mutateStats, mutateApps]);

  const handleOpenApproveModal = (app: AdminPtApplication) => {
    setSelectedApp(app);
    setModalAction('APPROVE');
    setActionNote('Đã phê duyệt hồ sơ Huấn luyện viên (PT)');
  };

  const handleOpenRejectModal = (app: AdminPtApplication) => {
    setSelectedApp(app);
    setModalAction('REJECT');
    setActionNote('Thông tin hồ sơ chưa phù hợp');
  };

  const handleCloseModal = () => {
    setSelectedApp(null);
    setModalAction(null);
    setActionNote('');
  };

  const handleSubmitAction = () => {
    if (!selectedApp || !modalAction) return;

    setSubmitting(true);
    const endpoint =
      modalAction === 'APPROVE'
        ? `/admin/pt-applications/${selectedApp.id}/approve`
        : `/admin/pt-applications/${selectedApp.id}/reject`;

    apiClient
      .post(endpoint, { note: actionNote })
      .then((res) => {
        toast.success(res.data.message || 'Thao tác thành công!');
        handleCloseModal();
        broadcastSync('PT_APPLICATION_UPDATED');
        void mutateStats();
        void mutateApps();
      })
      .catch((err) => {
        console.error('Error updating application:', err);
        toast.error('Có lỗi xảy ra khi xử lý đơn đăng ký!');
      })
      .finally(() => setSubmitting(false));
  };

  const filteredApps = applications.filter((app) => {
    const matchesStatus = filterStatus === 'ALL' || app.status === filterStatus;
    const matchesSearch =
      app.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      app.email.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="space-y-4 sm:space-y-6 md:space-y-8">
      {/* Component 1: Hero Stats Overview */}
      <CoachReviewHeroStats stats={stats ?? null} />

      {/* Component 2: Filters & Search */}
      <CoachReviewFilterBar
        filterStatus={filterStatus}
        pendingCount={stats?.pendingApps ?? applications.filter((a) => a.status === 'PENDING').length}
        searchTerm={searchTerm}
        onFilterChange={setFilterStatus}
        onSearchChange={setSearchTerm}
      />

      {/* Component 3: Applications List */}
      <CoachReviewList
        applications={filteredApps}
        loading={loading}
        onApprove={handleOpenApproveModal}
        onReject={handleOpenRejectModal}
      />

      {/* Component 4: Action Modal (Approve / Reject) */}
      <CoachReviewActionModal
        isOpen={Boolean(selectedApp && modalAction)}
        application={selectedApp}
        action={modalAction}
        actionNote={actionNote}
        submitting={submitting}
        onNoteChange={setActionNote}
        onClose={handleCloseModal}
        onSubmit={handleSubmitAction}
      />
    </div>
  );
}
export default CoachReviewPage;