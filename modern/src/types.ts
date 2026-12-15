export type RecordData = Record<string, any>;
export interface PlatformRating { src: string; label?: string; value: number; votes?: number; url?: string }
export interface Item extends RecordData { k: string; n: string; t: string; i?: string; bd?: string; g?: string; d?: number; y?: number; r?: number; ri?: number; rtm?: number; sk?: string; s?: number; e?: number; plot?: string; episodes?: Item[] }
export interface Profile extends RecordData { id: string; name: string; avatar?: number | string; admin?: boolean; hasPin?: boolean; kids?: boolean; guest?: boolean }
export interface Language { code: string; name: string; dir?: string }
export interface Dictionary { name: string; dir?: string; text: Record<string, string | string[] | Record<string, string>> }
