// What `@re-runes/react/next/navigation` uses of Next.js, so that this package builds without it.
declare module 'next/navigation' {
  export function useSearchParams(): { toString(): string };
  export function usePathname(): string;
  export function useRouter(): {
    push(href: string, options?: { scroll?: boolean }): void;
    replace(href: string, options?: { scroll?: boolean }): void;
  };
}
