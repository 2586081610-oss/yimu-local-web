import React from 'react';
import {
  BookOpen,
  Car,
  Gamepad2,
  Gift,
  HeartPulse,
  Home,
  MoreHorizontal,
  ShoppingBag,
  TrendingUp,
  Utensils,
} from 'lucide-react';

interface CategoryBadgeProps {
  parentCategoryId: number;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
}

const PARENT_STYLE: Record<number, { bg: string; fg: string; Icon: React.FC<{ className?: string }> }> = {
  7: { bg: '#FFF3E8', fg: '#F3852F', Icon: Utensils },
  8: { bg: '#FDECF2', fg: '#ED2079', Icon: ShoppingBag },
  6: { bg: '#EBF4FF', fg: '#3498DB', Icon: Car },
  4: { bg: '#EEFBF7', fg: '#48AB93', Icon: Home },
  5: { bg: '#F4EEFF', fg: '#833DFF', Icon: Gamepad2 },
  1: { bg: '#FFEEEE', fg: '#FB5655', Icon: HeartPulse },
  2: { bg: '#FFF0F6', fg: '#E03BE4', Icon: Gift },
  3: { bg: '#EDF2FF', fg: '#4C6EF5', Icon: BookOpen },
  9: { bg: '#E6F7F2', fg: '#48AB93', Icon: TrendingUp },
  99: { bg: '#F2F3F5', fg: '#8A919F', Icon: MoreHorizontal },
};

export const CategoryBadge: React.FC<CategoryBadgeProps> = ({
  parentCategoryId,
  label,
  size = 'md',
  active = false,
}) => {
  const cfg = PARENT_STYLE[parentCategoryId] || PARENT_STYLE[99];
  const Icon = cfg.Icon;
  const dim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-9 h-9';
  const iconDim = size === 'sm' ? 'w-3.5 h-3.5' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';

  return (
    <div
      className={`${dim} rounded-xl flex items-center justify-center shrink-0 transition-colors`}
      style={{
        backgroundColor: active ? 'var(--bk-primary)' : cfg.bg,
        color: active ? '#ffffff' : cfg.fg,
      }}
      title={label}
    >
      <Icon className={iconDim} />
    </div>
  );
};
