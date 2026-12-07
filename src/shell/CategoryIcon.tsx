import React from 'react';
import {
  Briefcase,
  Calculator,
  Code2,
  Database,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Megaphone,
  Palette,
  ShieldCheck,
  Type,
} from 'lucide-react';
import type { CategoryId } from '../types/tool';

export const CategoryIcon: React.FC<{ category: CategoryId; className?: string }> = ({
  category,
  className = 'h-4 w-4',
}) => {
  switch (category) {
    case 'images':
      return <ImageIcon className={className} />;
    case 'pdf':
      return <FileText className={className} />;
    case 'data':
      return <Database className={className} />;
    case 'developer':
      return <Code2 className={className} />;
    case 'text':
      return <Type className={className} />;
    case 'design':
      return <Palette className={className} />;
    case 'files':
      return <FolderOpen className={className} />;
    case 'utilities':
      return <Calculator className={className} />;
    case 'business':
      return <Briefcase className={className} />;
    case 'social':
      return <Megaphone className={className} />;
    case 'security':
      return <ShieldCheck className={className} />;
    case 'media':
      return <Film className={className} />;
  }
};

export const BrandLogo: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
    <defs>
      <linearGradient id="briktools-logo" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#1d4ed8" />
        <stop offset="100%" stopColor="#0ea5e9" />
      </linearGradient>
    </defs>
    <rect width="32" height="32" rx="8" fill="url(#briktools-logo)" />
    <rect x="5.5" y="6.5" width="12" height="5" rx="1.6" fill="#ffffff" />
    <rect x="19" y="6.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fillOpacity="0.72" />
    <rect x="5.5" y="13.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fillOpacity="0.72" />
    <rect x="14.5" y="13.5" width="12" height="5" rx="1.6" fill="#ffffff" />
    <rect x="5.5" y="20.5" width="12" height="5" rx="1.6" fill="#ffffff" />
    <rect x="19" y="20.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fillOpacity="0.72" />
  </svg>
);
