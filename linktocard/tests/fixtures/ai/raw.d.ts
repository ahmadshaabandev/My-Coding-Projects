// Vite's ?raw imports of the feed fixtures: the file's text. Referenced from tests/ai-batches.test.ts.
declare module '*.xml?raw' {
  const text: string
  export default text
}
