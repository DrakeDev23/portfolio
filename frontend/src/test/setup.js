import '@testing-library/jest-dom/vitest'

// jsdom does not implement these browser APIs used by the portfolio components.
class IntersectionObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.IntersectionObserver ??= IntersectionObserverStub
globalThis.ResizeObserver ??= IntersectionObserverStub

if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })
}

window.scrollTo = () => {}
window.scrollBy = () => {}
Element.prototype.scrollIntoView ??= () => {}
