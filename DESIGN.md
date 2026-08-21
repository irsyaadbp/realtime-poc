# De Stijl Abstrato

**Version:** alpha  
**Type:** Geometric, minimalist, structured  
**Era:** Early 20th Century, Neoplasticism

## Direction

An abstract De Stijl landing page built from a strict grid, bold black rules, primary-color planes, asymmetrical balance, sharp corners, and restrained Helvetica typography. Composition is the decoration: no gradients, shadows, rounded containers, or ornamental elements.

## Palette

| Token | Value | Use |
| --- | --- | --- |
| `--primary-red-destijl` | `#FF0000` | Accent blocks, active states |
| `--primary-blue-destijl` | `#0000FF` | Secondary blocks, links |
| `--primary-yellow-destijl` | `#FFFF00` | Highlights, badges |
| `--black-destijl` | `#000000` | Type, borders, grid rules |
| `--white-destijl` | `#FFFFFF` | Page background, inverse type |
| `--grey-destijl` | `#808080` | Supporting copy |

## Layout

- White canvas with a 12-column desktop grid and `10px` gutters.
- `2px` black borders define sections, cards, controls, and artwork.
- Desktop layouts use asymmetrical spans; mobile collapses to a single column while preserving the visual rhythm.
- Required sections: navbar, hero, features, testimonials, pricing, final CTA, and full footer.

## Typography

- Font: `Helvetica, Arial, sans-serif`.
- Headlines are uppercase, black, compact, and high contrast.
- Body copy is short, direct, and grey.
- Buttons use uppercase labels, black rules, and clear hover inversion.

## Interaction

- Every interactive element uses a pointer cursor and a smooth transition.
- Hover states may invert colors or shift a block by a few pixels, but must remain crisp and geometric.
- Accessibility: visible focus rings, semantic landmarks, descriptive labels, and sufficient contrast.

## CSS variables

```css
:root {
  --primary-red-destijl: #FF0000;
  --primary-blue-destijl: #0000FF;
  --primary-yellow-destijl: #FFFF00;
  --black-destijl: #000000;
  --white-destijl: #FFFFFF;
  --grey-destijl: #808080;
  --grid-gap-destijl: 10px;
  --font-destijl: 'Helvetica', Arial, sans-serif;
}
```

## Visual checklist

- Strong grid layout
- Bold black lines
- Blocks of primary colors
- Asymmetrical balance
- Minimalist typography
- Sharp corners
- Full light mode; no dark mode
