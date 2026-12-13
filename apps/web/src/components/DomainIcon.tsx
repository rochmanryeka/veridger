import React from 'react';
import {
  Award,
  Banknote,
  Briefcase,
  Car,
  CircleEllipsis,
  CreditCard,
  Film,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  PiggyBank,
  PlusCircle,
  Receipt,
  ShoppingBag,
  Smartphone,
  Store,
  Tag,
  Target,
  TrendingUp,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';

const ICON_MAP: Record<string, React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>> = {
  utensils: Utensils,
  car: Car,
  'shopping-bag': ShoppingBag,
  receipt: Receipt,
  'heart-pulse': HeartPulse,
  film: Film,
  'graduation-cap': GraduationCap,
  users: Users,
  home: Home,
  'circle-ellipsis': CircleEllipsis,
  briefcase: Briefcase,
  award: Award,
  store: Store,
  'trending-up': TrendingUp,
  gift: Gift,
  'plus-circle': PlusCircle,
  banknote: Banknote,
  landmark: Landmark,
  smartphone: Smartphone,
  'credit-card': CreditCard,
  'piggy-bank': PiggyBank,
  wallet: Wallet,
  target: Target,
  tag: Tag,
};

export function DomainIcon({
  name,
  size = 16,
  className = '',
}: {
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const Icon = (name && ICON_MAP[name]) || Tag;
  return <Icon size={size} strokeWidth={1.65} className={className} />;
}

export function walletTypeIconName(type: string): string {
  switch (type) {
    case 'cash':
      return 'banknote';
    case 'bank':
      return 'landmark';
    case 'ewallet':
      return 'smartphone';
    case 'credit':
      return 'credit-card';
    case 'savings':
      return 'piggy-bank';
    default:
      return 'wallet';
  }
}

export function walletTypeLabel(type: string): string {
  switch (type) {
    case 'cash':
      return 'Tunai';
    case 'bank':
      return 'Bank';
    case 'ewallet':
      return 'E-Wallet';
    case 'credit':
      return 'Kredit';
    case 'savings':
      return 'Tabungan';
    default:
      return 'Dompet';
  }
}
