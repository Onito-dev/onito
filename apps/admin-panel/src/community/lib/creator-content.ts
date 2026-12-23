export type CreatorProfile = {
  id: string; name: string; bio: string; avatar: string | null; team: boolean;
  publicProfile: boolean; trusted: boolean; followed?: boolean; visible?: boolean; banner?: string | null;
};
export type ContentKind = 'video' | 'pdf' | 'photo' | 'article';
export type ContentStatus = 'draft' | 'pending' | 'published' | 'rejected' | 'archived';
export type CreatorPost = {
  id: string; creatorId: string; creatorName: string; game: string; gameTitle: string;
  editionId: string | null; editionName: string | null; kind: ContentKind; title: string; body: string;
  language: string; url: string | null; image: string | null; featured: boolean;
  publishedAt: string | null; status: ContentStatus; reason: string | null; revision: number;
  thumbnail?: string | null; durationMinutes?: number | null;
};
export type CreatorPlaylist = { id: string; creatorId: string; title: string; description: string; postIds: string[]; publicPlaylist: boolean };
export type ContentPage<T> = { items: T[]; hasMore: boolean };
export const contentKinds: Record<ContentKind, string> = { video: 'ویدئو', pdf: 'فایل PDF', photo: 'عکس', article: 'نوشته' };
export const contentStatuses: Record<ContentStatus, string> = {
  draft: 'پیش‌نویس', pending: 'در انتظار بررسی', published: 'منتشرشده', rejected: 'ردشده', archived: 'جمع‌آوری‌شده',
};
