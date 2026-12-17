import test from 'node:test';
import assert from 'node:assert/strict';
import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';

const { normalizeWebsiteThemeConfig } = await import(
  '../dist/modules/website/services/website-sites.service.js'
);
const { UpdateSiteSettingsDto } = await import(
  '../dist/modules/website/dto/site.dto.js'
);

test('normalizeWebsiteThemeConfig returns undefined when omitted to preserve backward compatibility', () => {
  assert.equal(normalizeWebsiteThemeConfig(undefined), undefined);
});

test('normalizeWebsiteThemeConfig normalizes null and valid modes', () => {
  assert.deepEqual(normalizeWebsiteThemeConfig(null), {
    pageBackgroundMode: 'DEFAULT_THEME',
    pageBackgroundColor: null,
  });

  assert.deepEqual(normalizeWebsiteThemeConfig({ pageBackgroundMode: 'PRIMARY' }), {
    pageBackgroundMode: 'PRIMARY',
    pageBackgroundColor: null,
  });

  assert.deepEqual(normalizeWebsiteThemeConfig({ pageBackgroundMode: 'SECONDARY' }), {
    pageBackgroundMode: 'SECONDARY',
    pageBackgroundColor: null,
  });

  assert.deepEqual(
    normalizeWebsiteThemeConfig({
      pageBackgroundMode: 'CUSTOM',
      pageBackgroundColor: '#1e3',
    }),
    {
      pageBackgroundMode: 'CUSTOM',
      pageBackgroundColor: '#11EE33',
    }
  );
});

test('normalizeWebsiteThemeConfig rejects invalid modes, missing custom hex, and malformed hex colors', () => {
  assert.throws(
    () => normalizeWebsiteThemeConfig({ pageBackgroundMode: 'ACCENT' }),
    BadRequestException
  );

  assert.throws(
    () => normalizeWebsiteThemeConfig({ pageBackgroundMode: 'CUSTOM' }),
    BadRequestException
  );

  assert.throws(
    () =>
      normalizeWebsiteThemeConfig({
        pageBackgroundMode: 'CUSTOM',
        pageBackgroundColor: 'not-a-hex',
      }),
    BadRequestException
  );

  assert.throws(
    () =>
      normalizeWebsiteThemeConfig({
        pageBackgroundMode: 'PRIMARY',
        pageBackgroundColor: '#12345',
      }),
    BadRequestException
  );
});

test('UpdateSiteSettingsDto validates nested themeConfig', () => {
  const validDto = plainToInstance(UpdateSiteSettingsDto, {
    themeConfig: {
      pageBackgroundMode: 'CUSTOM',
      pageBackgroundColor: '#0F172A',
    },
  });
  assert.equal(validateSync(validDto).length, 0);

  const invalidDto = plainToInstance(UpdateSiteSettingsDto, {
    themeConfig: {
      pageBackgroundMode: 'INVALID_MODE',
      pageBackgroundColor: 'red',
    },
  });
  assert.ok(validateSync(invalidDto).length > 0);
});

test('normalizeWebsiteThemeConfig validates websiteThemeMode and preserves legacy pageBackground fields', () => {
  const merged = normalizeWebsiteThemeConfig(
    { websiteThemeMode: 'LIGHT' },
    { pageBackgroundMode: 'CUSTOM', pageBackgroundColor: '#FB0404' }
  );
  assert.deepEqual(merged, {
    websiteThemeMode: 'LIGHT',
    pageBackgroundMode: 'CUSTOM',
    pageBackgroundColor: '#FB0404',
  });

  assert.throws(
    () => normalizeWebsiteThemeConfig({ websiteThemeMode: 'SEPIA' }),
    BadRequestException
  );

  const validThemeDto = plainToInstance(UpdateSiteSettingsDto, {
    themeConfig: { websiteThemeMode: 'DARK' },
  });
  assert.equal(validateSync(validThemeDto).length, 0);
});
