import type { Spec } from "./specs";

export type Attribute = { label: string; value: string; unit: string };
export type MediaKind = "image" | "video" | "document";
export type MediaItem = {
  id: string;
  kind: MediaKind;
  title: string;
  link: string;
  source: "workdrive" | "youtube" | "vimeo" | "url";
  /** The WorkDrive file of an image (the server reads it). */
  file_id: string;
  /** The player of a YouTube or Vimeo video. */
  embed: string;
};
export type ProductModel = { id: string; name: string; summary: string; image: string };

/** What the grid shows and the filters work on. */
export type ProductCard = {
  id: string;
  slug: string;
  name: string;
  kind: "product" | "service";
  category_id: string | null;
  eyebrow: string;
  tagline: string;
  cover: string;
  tags: string[];
  attributes: Attribute[];
  models: string[];
  status: "draft" | "published";
  updated_at: number;
};
export type Product = Omit<ProductCard, "models"> & {
  overview: string;
  highlights: string[];
  patent: string;
  warranty: string;
  models: ProductModel[];
  media: MediaItem[];
  related: string[];
  related_cards: ProductCard[];
};
export type Category = { id: string; name: string; position: number; count: number };
export type Catalog = { can_manage: boolean; categories: Category[]; specs: Spec[]; products: ProductCard[] };
export type SelectionLine = {
  id: string;
  product: { id: string; slug: string; name: string; cover: string } | null;
  model: string;
  quantity: number;
  note: string;
  project: { id: string; name: string } | null;
  created_at: number;
};
export type FolderMedia = {
  more: boolean;
  images: { kind: MediaKind; title: string; link: string }[];
  videos: { kind: MediaKind; title: string; link: string }[];
  documents: { kind: MediaKind; title: string; link: string }[];
};
