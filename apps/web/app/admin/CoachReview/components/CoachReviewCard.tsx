'use client';

import React from 'react';
import Image from 'next/image';
import {
  UserCheck,
  UserX,
  Clock,
  Award,
  ExternalLink,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import type { CoachReviewCardProps } from '../../../../interface';
import { getAvatarUrl } from '../../../../utils/avatar';

const CoachReviewCard = ({
  application,
  onApprove,
  onReject,
}: CoachReviewCardProps) => {
  const {
    fullName,
    email,
    phone,
    avatarUrl,
    experienceYears,
    specialties,
    certificateUrl,
    bio,
    adminNote,
    status,
  } = application;

  return (
    <div
      className={`rounded-xl sm:rounded-2xl p-4 sm:p-5 md:p-6 border transition-all space-y-4 bg-white dark:bg-[#121a15] shadow-xs dark:shadow-none ${
        status === 'PENDING'
          ? 'border-amber-400/50 dark:border-amber-500/30'
          : status === 'APPROVED'
            ? 'border-emerald-500/40 dark:border-[#10b981]/30'
            : 'border-rose-400/50 dark:border-rose-500/30 opacity-80'
      }`}
    >
      {/* Left Column: Avatar & Basic Info */}
      <div className="flex flex-col sm:flex-row items-start gap-3.5 sm:gap-4">
        <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl sm:rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 shrink-0 bg-slate-100 dark:bg-white/5 flex items-center justify-center font-extrabold text-2xl text-emerald-600 dark:text-[#10b981] relative">
          <Image
            src={getAvatarUrl(avatarUrl)}
            alt={fullName}
            width={64}
            height={64}
            className="w-full h-full object-cover"
            unoptimized={
              getAvatarUrl(avatarUrl).startsWith('data:') ||
              getAvatarUrl(avatarUrl).includes('/users/')
            }
          />
        </div>

        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">{fullName}</h3>
            {status === 'PENDING' && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold border border-amber-500/30 flex items-center gap-1 shrink-0">
                <Clock size={12} />
                Chờ xét duyệt
              </span>
            )}
            {status === 'APPROVED' && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 dark:bg-[#10b981]/20 text-emerald-600 dark:text-[#10b981] text-[10px] font-bold border border-emerald-500/30 flex items-center gap-1 shrink-0">
                <CheckCircle2 size={12} />
                Đã duyệt PT
              </span>
            )}
            {status === 'REJECTED' && (
              <span className="px-2.5 py-0.5 rounded-full bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[10px] font-bold border border-rose-500/30 flex items-center gap-1 shrink-0">
                <XCircle size={12} />
                Đã từ chối
              </span>
            )}
          </div>

          <p className="text-xs text-slate-600 dark:text-white/60 font-medium break-all sm:break-normal">
            Email: <strong className="text-slate-900 dark:text-white">{email}</strong> {phone ? `• SĐT: ${phone}` : ''}
          </p>

          {/* Specialties & Experience */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-1">
            <span className="bg-emerald-50 dark:bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981] text-[11px] sm:text-xs font-bold px-2.5 py-0.5 rounded-md border border-emerald-300/60 dark:border-[#10b981]/30 flex items-center gap-1">
              <Award size={13} />
              {experienceYears} năm kinh nghiệm
            </span>
            {specialties.map((spec, idx) => (
              <span
                key={idx}
                className="bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-white/70 text-[11px] sm:text-xs font-medium px-2.5 py-0.5 rounded-md border border-slate-200 dark:border-white/10"
              >
                {spec}
              </span>
            ))}
          </div>

          {bio && <p className="text-xs text-slate-600 dark:text-white/70 italic pt-1 max-w-2xl leading-relaxed">&quot;{bio}&quot;</p>}

          {adminNote && (
            <div className="mt-2 p-2.5 rounded-xl bg-amber-50 dark:bg-white/5 border border-amber-200 dark:border-white/10 text-xs text-amber-800 dark:text-amber-300">
              <strong>Ghi chú Admin:</strong> {adminNote}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Certificate Link & Action Buttons */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center md:items-end justify-between gap-3 sm:gap-4 shrink-0 border-t pt-3.5 sm:pt-4 border-slate-200 dark:border-white/10">
        {certificateUrl ? (
          <a
            href={certificateUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-500/30 text-xs font-bold hover:bg-blue-100 dark:hover:bg-blue-500/20 transition-colors"
          >
            <ExternalLink size={14} />
            Chứng chỉ đính kèm (nếu có)
          </a>
        ) : (
          <span className="text-xs text-slate-500 dark:text-white/60 font-medium inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            PT Freelance
          </span>
        )}

        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          {status !== 'APPROVED' && (
            <button
              type="button"
              suppressHydrationWarning
              onClick={() => onApprove(application)}
              className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl bg-[#10b981] text-[#003824] text-xs font-extrabold hover:opacity-90 transition-opacity flex items-center justify-center gap-1 shadow-xs dark:shadow-[0_0_12px_rgba(16,185,129,0.3)] cursor-pointer text-center"
            >
              <UserCheck size={16} />
              Phê duyệt HLV
            </button>
          )}

          {status !== 'REJECTED' && (
            <button
              type="button"
              suppressHydrationWarning
              onClick={() => onReject(application)}
              className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl bg-rose-50 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/40 text-xs font-bold hover:bg-rose-100 dark:hover:bg-rose-500/30 transition-colors flex items-center justify-center gap-1 cursor-pointer text-center"
            >
              <UserX size={16} />
              Từ chối
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default CoachReviewCard;
