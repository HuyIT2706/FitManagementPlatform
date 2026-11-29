/* eslint-disable @next/next/no-img-element */
'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { Award } from 'lucide-react';
import apiClient from '../../../../api/axios';
import { toast } from '../../../../utils/toast';
import { getAvatarUrl } from '../../../../utils/avatar';
import type { PtProfileCardProps } from '../../../../interface';

const EditPtProfileModal = dynamic(() => import('./EditPtProfileModal'), {
  ssr: false,
  loading: () => null,
});

const PtProfileCard = ({
  userData,
  totalStudents,
  completedHours,
  onProfileUpdated,
  isEditOpen: externalEditOpen,
  setIsEditOpen: externalSetIsEditOpen,
}: PtProfileCardProps) => {
  const [internalEditOpen, setInternalEditOpen] = useState(false);

  const isEditOpen = externalEditOpen !== undefined ? externalEditOpen : internalEditOpen;
  const setIsEditOpen = externalSetIsEditOpen || setInternalEditOpen;

  const [fullName, setFullName] = useState(userData?.fullName || '');
  const [avatarUrl, setAvatarUrl] = useState(userData?.avatarUrl || '');
  const [bio, setBio] = useState(
    userData?.ptApplication?.bio ||
      'HLV Cá Nhân Chuyên Nghiệp 1:1 • Giúp bạn lột xác vóc dáng an toàn & khoa học'
  );
  const [experienceYears, setExperienceYears] = useState(
    userData?.ptApplication?.experienceYears || 4
  );
  const [specialties, setSpecialties] = useState<string[]>(
    userData?.ptApplication?.specialties?.length
      ? userData.ptApplication.specialties
      : ['Tăng cơ giảm mỡ', 'Phục hồi chấn thương', 'Tập luyện 1:1']
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (userData) {
      setFullName(userData.fullName || '');
      setAvatarUrl(userData.avatarUrl || '');
      if (userData.ptApplication?.bio) setBio(userData.ptApplication.bio);
      if (userData.ptApplication?.experienceYears) {
        setExperienceYears(userData.ptApplication.experienceYears);
      }
      if (userData.ptApplication?.specialties?.length) {
        setSpecialties(userData.ptApplication.specialties);
      }
    }
  }, [userData]);

  const availableSpecialties = [
    'Tăng cơ giảm mỡ',
    'Phục hồi chấn thương',
    'Tập luyện 1:1',
    'Giảm béo phì',
    'Dinh dưỡng thể thao',
    'Tăng thể lực & Sức bền',
  ];

  const handleSaveProfile = () => {
    setSaving(true);
    apiClient
      .patch('/pt/profile', {
        fullName,
        avatarUrl: avatarUrl || undefined,
        bio,
        experienceYears,
        specialties,
      })
      .then(() => {
        setSaving(false);
        setIsEditOpen(false);
        toast.success('Đã cập nhật thông tin hồ sơ HLV thành công!');
        if (onProfileUpdated) onProfileUpdated();
      })
      .catch((err) => {
        console.error(err);
        setSaving(false);
        toast.error('Không thể cập nhật hồ sơ HLV!');
      });
  };

  return (
    <>
      <div className="bento-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 space-y-4 sm:space-y-6 border border-slate-200 dark:border-outline-variant/30 text-center relative overflow-hidden bg-white dark:bg-[#121620]/80">
        {/* Top Action Header */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setIsEditOpen(true)}
            className="px-3 sm:px-3.5 py-1.5 rounded-xl bg-primary/10 border border-primary/30 text-primary-dark dark:text-primary text-xs font-bold flex items-center gap-1.5 hover:bg-primary/20 transition-all cursor-pointer"
          >
            Chỉnh sửa hồ sơ HLV
          </button>
        </div>

        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden mx-auto border-2 border-primary shadow-[0_0_20px_rgba(102,200,28,0.4)] bg-slate-100 dark:bg-surface-bright">
          <img
            src={getAvatarUrl(userData?.avatarUrl)}
            alt="Avatar"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="space-y-1.5 sm:space-y-2">
          <h1 className="text-xl sm:text-2xl font-extrabold font-headline-md text-slate-900 dark:text-on-surface truncate px-2">
            {fullName || userData?.fullName || 'Coach Huấn Luyện Viên'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-on-surface-variant font-medium truncate px-2">
            {userData?.email || 'pt@nutricore.com'}
          </p>

          <p className="text-xs text-slate-700 dark:text-on-surface/80 italic max-w-lg mx-auto leading-relaxed pt-1 px-2">
            &quot;{bio}&quot;
          </p>

          {/* Specialization Tags */}
          <div className="flex flex-wrap justify-center gap-1.5 pt-1.5 sm:pt-2">
            <span className="bg-primary/15 text-primary-dark dark:text-primary text-[10px] sm:text-[11px] font-bold px-2.5 sm:px-3 py-1 rounded-full border border-primary/30 flex items-center gap-1">
              <Award size={13} />
              {experienceYears} năm kinh nghiệm
            </span>
            {specialties.map((spec) => (
              <span
                key={spec}
                className="bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-on-surface-variant text-[10px] sm:text-[11px] font-semibold px-2.5 py-1 rounded-full border border-slate-200 dark:border-white/10"
              >
                {spec}
              </span>
            ))}
          </div>
        </div>

        {/* Real Backend PT Stats */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 pt-3 sm:pt-4 border-t border-slate-200 dark:border-white/10 max-w-md mx-auto">
          <div className="bg-slate-50 dark:bg-surface-bright/30 p-3 sm:p-3.5 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-white/5">
            <span className="text-xl sm:text-2xl font-extrabold text-primary-dark dark:text-primary block truncate">{totalStudents}</span>
            <span className="text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-on-surface-variant">Học viên VIP</span>
          </div>
          <div className="bg-slate-50 dark:bg-surface-bright/30 p-3 sm:p-3.5 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-white/5">
            <span className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-on-surface block truncate">{completedHours}+</span>
            <span className="text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-on-surface-variant">Buổi hoàn thành</span>
          </div>
        </div>
      </div>

      {/* Standalone Floating Modal for Editing PT Profile */}
      <EditPtProfileModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        userData={userData}
        fullName={fullName}
        setFullName={setFullName}
        bio={bio}
        setBio={setBio}
        experienceYears={experienceYears}
        setExperienceYears={setExperienceYears}
        specialties={specialties}
        setSpecialties={setSpecialties}
        availableSpecialties={availableSpecialties}
        saving={saving}
        onSave={handleSaveProfile}
        avatarUrl={avatarUrl}
        setAvatarUrl={setAvatarUrl}
      />
    </>
  );
};

export default PtProfileCard;
