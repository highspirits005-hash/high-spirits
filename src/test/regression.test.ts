import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Static guards for Phase 3.0B's strict scope.
 *
 * These read the source of the files that MUST NOT change behaviour, so a future
 * edit that drags Strapi CMS content, WhatsApp ordering or the cart into the CRM
 * migration fails here rather than in production.
 */

const root = resolve(__dirname, '..', '..');
const read = (relativePath: string) =>
  readFileSync(resolve(root, relativePath), 'utf8');

/** Source with comments stripped, so prose about Strapi/auth cannot mask real code. */
const readCode = (relativePath: string) =>
  read(relativePath)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');

describe('Strapi CMS content requests are unchanged', () => {
  const cmsFiles = [
    'src/pages/Index.tsx',
    'src/pages/Menu.tsx',
    'src/pages/Blogs.tsx',
    'src/pages/BlogDetail.tsx',
    'src/pages/Gallery.tsx',
    'src/pages/Events.tsx',
    'src/components/DishGrid.tsx',
    'src/components/IngredientsShowcase.tsx',
  ];

  it.each(cmsFiles)('%s still fetches from Strapi', (file) => {
    const source = read(file);
    expect(source).toMatch(/strapiapp\.com|admin\.highspirits\.au|API_BASE_URL/);
  });

  it.each(cmsFiles)('%s does not import the CRM client', (file) => {
    expect(read(file)).not.toMatch(/crmApi/);
  });

  it('src/lib/api.ts still points at the Strapi CMS and knows nothing of the CRM', () => {
    const source = read('src/lib/api.ts');
    expect(source).toContain('VITE_API_BASE_URL');
    expect(source).toContain('https://admin.highspirits.au');
    expect(source).not.toMatch(/crm|CRM/);
  });

  it('the CRM client is separate from the CMS client', () => {
    const source = readCode('src/lib/crmApi.ts');
    expect(source).toContain('VITE_CRM_API_BASE_URL');
    // No Strapi fallback of any kind.
    expect(source).not.toMatch(/strapiapp\.com/);
    expect(source).not.toMatch(/import\.meta\.env\.VITE_API_BASE_URL/);
    expect(source).not.toContain('admin.highspirits.au');
    expect(source).not.toMatch(/from ['"].*\/api['"]/);
  });
});

describe('migrated components no longer POST to Strapi', () => {
  it.each(['src/pages/Contact.tsx', 'src/components/WalkInPopup.tsx'])(
    '%s contains no Strapi URL and no direct fetch',
    (file) => {
      const source = read(file);
      expect(source).not.toMatch(/strapiapp\.com/);
      expect(source).not.toMatch(/admin\.highspirits\.au/);
      expect(source).not.toMatch(/api\/contact-forms/);
      expect(source).not.toMatch(/api\/walk-ins/);
      // URL construction lives in crmApi.ts only.
      expect(source).not.toMatch(/\bfetch\(/);
      expect(source).toMatch(/from '@\/lib\/crmApi'/);
    },
  );

  it('Contact.tsx sends the Contact Form source and a relative sourcePage', () => {
    const source = read('src/pages/Contact.tsx');
    expect(source).toContain("source: 'Contact Form'");
    expect(source).toContain('sourcePage: getSourcePage()');
  });

  it('WalkInPopup.tsx sends the Walk-In Popup source and preserves wire field names', () => {
    const source = read('src/components/WalkInPopup.tsx');
    expect(source).toContain("source: 'Walk-In Popup'");
    expect(source).toContain('sourcePage: getSourcePage()');
    expect(source).toContain('fullName');
    expect(source).toContain('phoneNumber');
    expect(source).toContain('enquiry');
  });
});

describe('no CRM credentials are ever sent', () => {
  it('the CRM client sends no cookies, auth headers or API keys', () => {
    const source = readCode('src/lib/crmApi.ts');
    expect(source).not.toMatch(/credentials:\s*['"]include['"]/);
    expect(source).not.toMatch(/Authorization/i);
    expect(source).not.toMatch(/api[-_]?key/i);
    expect(source).not.toMatch(/Bearer/);
  });

  it.each(['src/pages/Contact.tsx', 'src/components/WalkInPopup.tsx'])(
    '%s sends no credentials',
    (file) => {
      const source = readCode(file);
      expect(source).not.toMatch(/credentials/i);
      expect(source).not.toMatch(/Authorization/i);
      expect(source).not.toMatch(/Bearer/);
    },
  );
});

describe('WhatsApp ordering and the cart preserve existing behaviour alongside CRM tracking', () => {
  it('CartContext still uses localStorage', () => {
    const source = read('src/context/CartContext.tsx');
    expect(source).toContain('localStorage');
    expect(source).not.toMatch(/crmApi/);
  });

  it('Cart.tsx still builds the wa.me checkout link, tracks orders via crmApi, and sends no credentials or Strapi calls', () => {
    const source = read('src/components/Cart.tsx');
    const code = readCode('src/components/Cart.tsx');
    expect(source).toMatch(/wa\.me/);
    expect(source).toContain('61420408809');
    expect(source).toMatch(/from '@\/lib\/crmApi'/);
    expect(source).toContain('submitWhatsAppOrder');
    expect(code).not.toMatch(/strapiapp\.com/);
    expect(code).not.toMatch(/admin\.highspirits\.au/);
    expect(code).not.toMatch(/credentials/i);
    expect(code).not.toMatch(/Authorization/i);
    expect(code).not.toMatch(/Bearer/);
  });

  it('CartDrawer.tsx does not touch the CRM', () => {
    expect(read('src/components/MenuUI/CartDrawer.tsx')).not.toMatch(/crmApi/);
  });
});

describe('no new runtime dependencies were introduced', () => {
  it('dependencies are unchanged; test tooling is dev-only', () => {
    const pkg = JSON.parse(read('package.json')) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const runtime = Object.keys(pkg.dependencies);
    expect(runtime).not.toContain('vitest');
    expect(runtime).not.toContain('jsdom');
    expect(runtime.filter((d) => d.startsWith('@testing-library/'))).toEqual([]);
    expect(Object.keys(pkg.devDependencies)).toContain('vitest');
  });
});
