export function formatTimeAgo(timestamp?: number): string {
  if (!timestamp) return 'Just now';
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return `${Math.max(0, seconds)}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export interface RankInfo {
  label: string;
  color: string;
  icon: string;
  description: string;
}

export const RANK_CAPACITY: Record<number, number> = {
  1: 2,
  2: 30,
  3: 180,
  4: 100,
  5: 210,
  6: 3000,
  7: 50000
};

export const CUSTOM_CAPACITY: Record<number, number> = {
  2: 12,
  3: 60,
  4: 40,
  5: 60,
  6: 1000,
  7: 10000
};

export const RANK_TITLES: Record<number, string[]> = {
  1: ['President', 'Vice President'],
  2: ['Cabinet Minister', 'Attorney General', 'National Security Head'],
  3: ['Speaker of Parliament', 'Deputy Speaker', 'Member of Parliament (MP)'],
  4: ['Chief Justice', 'Supreme Court Justice', 'High Court Judge', 'Magistrate'],
  5: ['Governor', 'Regional President', 'Resident Commissioner'],
  6: ['Mayor', 'Deputy Mayor', 'Local Representative'],
  7: ['Head of Sector', 'Village Supervisor'],
  8: ['Citizen']
};

export function getRankInfo(rank: number = 8): RankInfo {
  switch (rank) {
    case 1:
      return { label: 'Absolute Authority', color: '#FFBF00', icon: 'shield-star', description: 'Amber Gold: Ultimate Leverage' };
    case 2:
      return { label: 'Executive Command', color: '#8A2BE2', icon: 'account-cog', description: 'Violet Purple: Elite Strategy' };
    case 3:
      return { label: 'Legislative Power', color: '#DC143C', icon: 'gavel', description: 'Crimson Red: Command Presence' };
    case 4:
      return { label: 'Judicial Authority', color: '#4169E1', icon: 'balance-scale', description: 'Royal Blue: Structured Governance' };
    case 5:
      return { label: 'Regional Control', color: '#50C878', icon: 'map-marker-radius', description: 'Emerald Green: Long-term Value' };
    case 6:
      return { label: 'Local Government', color: '#00FFFF', icon: 'city', description: 'Cyan: System Connectivity' };
    case 7:
      return { label: 'Community Rep', color: '#C0C0C0', icon: 'account-group', description: 'Silver Grey: Framework Support' };
    case 8:
    default:
      return { label: 'Citizen', color: '#4a7582', icon: 'account', description: 'Slate Grey: General Population' };
  }
}

export function parseLocationId(id: string): string {
    if (!id) return '';
    
    let label = '';
    if (!id.includes('/')) {
        label = id.toUpperCase();
    } else {
        const parts = id.split('/');
        label = parts[parts.length - 1].replace('--', ' ').toUpperCase();
    }

    // Surgical removal of "REPUBLIC" while preserving the rest of the name
    return label.replace(/\bREPUBLIC\b/g, '').replace(',', '').trim();
}

export function formatLocation(district?: string, county?: string, village?: string): string {
    const parts = [district, county, village].map(p => {
        if (!p) return null;
        
        let label = p.includes('/') ? parseLocationId(p) : p.replace('--', ' ').replace(',', '').toUpperCase();
        
        // Surgical removal of "REPUBLIC"
        label = label.replace(/\bREPUBLIC\b/g, '').trim();
        
        return label === '' ? null : label;
    }).filter(p => p !== null);

    return parts.length > 0 ? parts.join(', ') : 'UNASSIGNED';
}
