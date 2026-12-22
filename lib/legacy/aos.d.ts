declare module 'aos' {
  const AOS: { init(o: { once?: boolean; duration?: number; easing?: string; offset?: number; disableMutationObserver?: boolean }): void };
  export default AOS;
}
