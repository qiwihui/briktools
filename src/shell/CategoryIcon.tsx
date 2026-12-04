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
      <linearGradient id="qiwihui-b1-logo" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#2563eb" />
        <stop offset="100%" stopColor="#60a5fa" />
      </linearGradient>
    </defs>
    <rect width="32" height="32" rx="8" fill="url(#qiwihui-b1-logo)" />
    <rect x="6" y="6" width="8.5" height="8.5" rx="2" fill="#ffffff" />
    <rect x="17.5" y="6" width="8.5" height="8.5" rx="2" fill="#ffffff" fillOpacity="0.65" />
    <rect x="6" y="17.5" width="8.5" height="8.5" rx="2" fill="#ffffff" fillOpacity="0.65" />
    <circle cx="21.75" cy="21.75" r="4.25" fill="#ffffff" />
  </svg>
);
