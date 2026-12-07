import { pages } from './src/pages.js';

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './*.html',
    ...pages.map(({ slug }) => `./${slug}/*.html`),
    './layers/*.html',
    './src/**/*.{js,jsx}',
  ],
  theme: {
    extend: {}
  },
  plugins: []
};
