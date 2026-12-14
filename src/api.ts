// The only place that calls Rust. Types mirror src-tauri/src/{fs_ops,places,error}.rs.
import { invoke } from "@tauri-apps/api/core";

export type Kind =
  | "dir" | "img" | "doc" | "pdf" | "code" | "zip" | "audio" | "video" | "sheet" | "disk" | "other";

export interface Entry {
  name: string;
  path: string;
  kind: Kind;
  size: number; // bytes, 0 for folders
  modified: number; // unix ms, 0 if unknown
  hidden: boolean;
  isSymlink: boolean;
}

export interface Place { id: string; label: string; path: string }
export interface Drive { name: string; path: string; total: number; available: number; removable: boolean }
export interface Places { home: string; places: Place[]; drives: Drive[] }

export type ErrorKind = "notFound" | "permissionDenied" | "notADirectory" | "invalidPath" | "io";
export interface AppError { kind: ErrorKind; message: string }

export const api = {
  listDir: (path: string) => invoke<Entry[]>("list_dir", { path }),
  countItems: (path: string) => invoke<number>("count_items", { path }),
  resolveDir: (input: string) => invoke<string>("resolve_dir", { input }),
  places: () => invoke<Places>("get_places"),
  storage: (path: string) => invoke<Drive | null>("storage", { path }),
};

export function asAppError(e: unknown): AppError {
  if (e && typeof e === "object" && "kind" in e && "message" in e) return e as AppError;
  return { kind: "io", message: String(e) };
}

/** Plain-language message for the UI. */
export function friendlyError(e: AppError): string {
  switch (e.kind) {
    case "permissionDenied": return "MoopsFiles doesn’t have permission to open this folder.";
    case "notFound": return "This folder no longer exists.";
    case "notADirectory": return "That’s a file, not a folder.";
    default: return e.message;
  }
}
