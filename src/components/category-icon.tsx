import {
  Baby, Banknote, Bike, Book, Briefcase, Building2, Bus, Car, Coffee, Dumbbell, Fuel, Gamepad2, Gift,
  GraduationCap, HeartPulse, Home, KeyRound, Landmark, Laptop, Music, PawPrint, PiggyBank, Pill, Plane,
  Repeat, Scissors, Shield, Shirt, ShoppingBag, ShoppingCart, Smartphone, Tag, Ticket, TrainFront,
  TrendingUp, Undo2, Utensils, Wine, Wrench, Zap, type LucideIcon, type LucideProps,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  "shopping-cart": ShoppingCart,
  utensils: Utensils,
  bus: Bus,
  fuel: Fuel,
  home: Home,
  zap: Zap,
  "heart-pulse": HeartPulse,
  ticket: Ticket,
  "shopping-bag": ShoppingBag,
  repeat: Repeat,
  plane: Plane,
  "graduation-cap": GraduationCap,
  shield: Shield,
  landmark: Landmark,
  "paw-print": PawPrint,
  gift: Gift,
  tag: Tag,
  briefcase: Briefcase,
  laptop: Laptop,
  "trending-up": TrendingUp,
  key: KeyRound,
  undo: Undo2,
  coffee: Coffee,
  car: Car,
  baby: Baby,
  dumbbell: Dumbbell,
  music: Music,
  gamepad: Gamepad2,
  book: Book,
  scissors: Scissors,
  wrench: Wrench,
  smartphone: Smartphone,
  shirt: Shirt,
  wine: Wine,
  pill: Pill,
  bike: Bike,
  train: TrainFront,
  building: Building2,
  "piggy-bank": PiggyBank,
  banknote: Banknote,
};

/** Icono de categoría a partir de su clave (ver `CATEGORY_ICON_KEYS`). Funciona en servidor y cliente. */
export function CategoryIcon({ name, ...props }: { name: string } & LucideProps) {
  const Icon = ICONS[name] ?? Tag;
  return <Icon aria-hidden {...props} />;
}
