// IntersectionObserver accounts for scroll-container clipping as well as the viewport.
// With no observer support, still suspend drawing in hidden browser tabs.
export const observeChartVisibility = (
  element: HTMLElement,
  onChange: (visible: boolean) => void,
): (() => void) => {
  let disposed = false
  let intersecting = typeof IntersectionObserver === 'undefined'
  let last: boolean | undefined
  const publish = () => {
    if (disposed) return
    const visible = intersecting && document.visibilityState !== 'hidden'
    if (visible === last) return
    last = visible
    onChange(visible)
  }
  const observer = typeof IntersectionObserver === 'undefined'
    ? undefined
    : new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === element) intersecting = entry.isIntersecting && entry.intersectionRatio > 0
      }
      publish()
    }, { threshold: [0, 0.001] })
  document.addEventListener('visibilitychange', publish)
  observer?.observe(element)
  publish()
  return () => {
    disposed = true
    observer?.disconnect()
    document.removeEventListener('visibilitychange', publish)
  }
}
