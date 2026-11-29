'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import apiClient from '../../api/axios';
import type { FoodItem, FoodPaginatedResponse } from '../../interface';
import { getRecentFoods, saveRecentFood } from '../../utils/recentFoods';

export const QUICK_FILTERS = [
  { id: 'HISTORY', label: 'Lịch sử' },
  { id: 'ALL', label: 'Tất cả' },
  { id: 'MEAT', label: 'Thịt & Cá' },
  { id: 'EGG', label: 'Trứng & Sữa' },
  { id: 'VEG', label: 'Rau củ' },
  { id: 'RICE', label: 'Cơm & Tinh bột' },
  { id: 'FRUIT', label: 'Trái cây' },
];

export type QuickFilterOption = (typeof QUICK_FILTERS)[number];

const SEARCH_PLACEHOLDER_BY_FILTER: Record<string, string> = {
  VEG: 'Tìm trong nhóm Rau củ (Ví dụ: cải ngọt, xà lách, súp lơ)...',
  MEAT: 'Tìm trong nhóm Thịt & Cá (Ví dụ: ức gà, cá hồi, thịt bò)...',
  EGG: 'Tìm trong nhóm Trứng & Sữa (Ví dụ: trứng gà, sữa chua, whey)...',
  RICE: 'Tìm trong nhóm Cơm & Tinh bột (Ví dụ: cơm trắng, yến mạch, khoai)...',
  FRUIT: 'Tìm trong nhóm Trái cây (Ví dụ: chuối, táo, bơ, dưa hấu)...',
};

const DEFAULT_SEARCH_PLACEHOLDER = 'Tìm kiếm món ăn theo tên hoặc danh mục...';

/**
 * Manages debounced food search, category filter tabs, pagination,
 * local recent-food caching, and stale-request cancellation.
 */
export const useFoodSearch = () => {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('ALL');

  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);
  const latestRequestId = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
      setCurrentPage(1);
    }, 500);

    return () => clearTimeout(timer);
  }, [query]);

  const fetchFoods = useCallback(
    async (q: string = '', page: number = 1, filterId: string = 'ALL') => {
      const currentReq = ++latestRequestId.current;
      setLoading(true);
      try {
        if (filterId === 'HISTORY' && (!q || q.trim() === '')) {
          const localHistory = getRecentFoods();
          if (localHistory.length > 0) {
            if (currentReq === latestRequestId.current) {
              setFoods(localHistory);
              setTotalPages(1);
              setTotalCount(localHistory.length);
              setLoading(false);
            }
            return;
          }
        }
        const isHistoryParam =
          filterId === 'HISTORY' && (!q || q.trim() === '')
            ? '&isHistory=true'
            : '';
        const catParam =
          filterId !== 'ALL' && filterId !== 'HISTORY'
            ? `&category=${filterId}`
            : '';
        const res = await apiClient.get<FoodPaginatedResponse | FoodItem[]>(
          `/nutrition/foods?q=${encodeURIComponent(q)}&page=${page}&limit=8${isHistoryParam}${catParam}`,
        );
        if (currentReq === latestRequestId.current) {
          if (res.data && 'data' in res.data && Array.isArray(res.data.data)) {
            setFoods(res.data.data);
            setTotalPages(res.data.totalPages || 1);
            setTotalCount(res.data.total || 0);
          } else if (Array.isArray(res.data)) {
            setFoods(res.data);
            setTotalPages(1);
            setTotalCount(res.data.length);
          }
        }
      } catch (error) {
        console.error('Error fetching foods:', error);
      } finally {
        if (currentReq === latestRequestId.current) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    fetchFoods(debouncedQuery, currentPage, selectedFilter);
  }, [debouncedQuery, currentPage, selectedFilter, fetchFoods]);

  const handleFilterClick = (filter: QuickFilterOption) => {
    setSelectedFilter(filter.id);
    setCurrentPage(1);
  };

  const clearSearch = () => {
    setQuery('');
    setDebouncedQuery('');
    setCurrentPage(1);
  };

  const submitSearch = () => {
    setDebouncedQuery(query);
    setCurrentPage(1);
  };

  const resetFilter = () => {
    setSelectedFilter('ALL');
    setCurrentPage(1);
  };

  const refreshFoods = () => {
    fetchFoods(debouncedQuery, currentPage, selectedFilter);
  };

  const recordRecentFood = (food: FoodItem) => {
    saveRecentFood(food);
  };

  const isSearching = loading || query !== debouncedQuery;
  const searchPlaceholder =
    SEARCH_PLACEHOLDER_BY_FILTER[selectedFilter] ?? DEFAULT_SEARCH_PLACEHOLDER;

  return {
    query,
    setQuery,
    selectedFilter,
    foods,
    loading,
    currentPage,
    setCurrentPage,
    totalPages,
    totalCount,
    isSearching,
    searchPlaceholder,
    handleFilterClick,
    clearSearch,
    submitSearch,
    resetFilter,
    refreshFoods,
    recordRecentFood,
  };
};
