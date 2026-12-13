import { createClient } from '@supabase/supabase-js';
import axios from 'axios';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// Configuration for Supabase Storage
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
const SUPABASE_BUCKET_NAME = process.env.SUPABASE_BUCKET_NAME || 'hris-uploads';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.warn("⚠️ [BOOT] Supabase Storage variables are MISSING (SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY). Uploads will fall back to local folder.");
} else {
  console.log(`✅ [BOOT] Supabase Storage configured. Bucket: ${SUPABASE_BUCKET_NAME}`);
}

export const supabase = (SUPABASE_URL && SUPABASE_KEY)
  ? createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;

/**
 * Uploads a local file to Supabase Storage
 * @param localPath Path to the file on disk
 * @param destinationFolder Folder name in the bucket (e.g., 'attendance')
 * @returns Public URL of the uploaded file
 */
export async function uploadToSupabase(localPath: string, destinationFolder: string, mimeType?: string): Promise<string> {
  const relativePath = path.relative(process.cwd(), localPath).replace(/\\/g, '/');
  const webPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;

  if (!supabase) {
    console.warn("Supabase Storage not configured. Falling back to local URL.");
    return webPath;
  }

  try {
    const fileContent = fs.readFileSync(localPath);
    const fileName = path.basename(localPath);
    const bucketName = SUPABASE_BUCKET_NAME || 'uploads';

    // Fallback to extension based detection if mimeType is not provided
    const finalMimeType = mimeType || getContentType(fileName);

    // Try to guess extension if missing, to ensure URL has proper extension for some picky clients
    const existingExt = path.extname(fileName);
    let ext = '';
    if (!existingExt && mimeType) {
      if (mimeType.includes('jpeg') || mimeType.includes('jpg')) ext = '.jpg';
      else if (mimeType.includes('png')) ext = '.png';
      else if (mimeType.includes('webp')) ext = '.webp';
      else if (mimeType.includes('svg')) ext = '.svg';
      else if (mimeType.includes('gif')) ext = '.gif';
    }
    const filePath = `${destinationFolder}/${fileName}${ext}`;

    const { data, error } = await supabase.storage
      .from(bucketName)
      .upload(filePath, fileContent, {
        cacheControl: '31536000',
        upsert: true,
        contentType: finalMimeType
      });

    if (error) throw error;

    // Get Public URL
    const { data: { publicUrl } } = supabase.storage
      .from(bucketName)
      .getPublicUrl(filePath);

    return publicUrl;
  } catch (error) {
    console.error("Supabase Upload Error (Falling back to local Mode):", error);
    // If upload fails, return local path as fallback instead of crashing
    return webPath;
  }
}

function getContentType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    case ".svg":
      return "image/svg+xml";
    case ".gif":
      return "image/gif";
    case ".pdf":
      return "application/pdf";
    default:
      return "application/octet-stream";
  }
}

/**
 * One-time idempotent migration: moves legacy Base64 data-URI Company.logoUrl
 * values into Supabase Storage so API responses (e.g. /api/users/me, /api/auth/login)
 * do not repeatedly transmit hundreds of KB of raw Base64 over Railway egress.
 * Runs only when SUPABASE_SERVICE_ROLE_KEY is configured and verifies HTTP 200
 * on the public URL before updating PostgreSQL.
 */
export async function migrateBase64CompanyLogos(prismaClient: any): Promise<void> {
  if (!supabase || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.log('[LOGO MIGRATION] Skipped: SUPABASE_SERVICE_ROLE_KEY not configured.');
    return;
  }

  try {
    const companies: Array<{ id: number; name: string; logoUrl: string | null }> =
      await prismaClient.company.findMany({
        where: { logoUrl: { startsWith: 'data:' } },
        select: { id: true, name: true, logoUrl: true }
      });

    if (companies.length === 0) {
      return;
    }

    const bucketName = SUPABASE_BUCKET_NAME || 'hris-uploads';
    console.log(`[LOGO MIGRATION] Found ${companies.length} base64 company logos to migrate to bucket "${bucketName}"...`);

    let migrated = 0;
    for (const c of companies) {
      try {
        const match = (c.logoUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!match) continue;

        const mimeType = match[1];
        const buffer = Buffer.from(match[2], 'base64');
        const ext = mimeType.includes('png')
          ? 'png'
          : mimeType.includes('webp')
            ? 'webp'
            : mimeType.includes('svg')
              ? 'svg'
              : mimeType.includes('gif')
                ? 'gif'
                : 'jpg';
        const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 12);
        const storagePath = `logos/company-${c.id}-${hash}.${ext}`;

        const { error: uploadErr } = await supabase.storage
          .from(bucketName)
          .upload(storagePath, buffer, {
            contentType: mimeType,
            cacheControl: '31536000',
            upsert: true
          });

        if (uploadErr) {
          console.warn(`[LOGO MIGRATION] Upload failed for company #${c.id} (${c.name}):`, uploadErr.message);
          continue;
        }

        const { data: { publicUrl } } = supabase.storage.from(bucketName).getPublicUrl(storagePath);

        // Verify public URL is reachable before modifying DB
        const headResp = await axios.head(publicUrl, { timeout: 8000 });
        if (headResp.status < 200 || headResp.status >= 300) {
          console.warn(`[LOGO MIGRATION] Verify failed (HTTP ${headResp.status}) for company #${c.id}`);
          continue;
        }

        await prismaClient.company.update({
          where: { id: c.id },
          data: { logoUrl: publicUrl }
        });

        migrated++;
        console.log(`[LOGO MIGRATION] Migrated company #${c.id} (${c.name}): ${Math.round((c.logoUrl?.length || 0) / 1024)} KB -> ${publicUrl}`);
      } catch (companyErr: any) {
        console.warn(`[LOGO MIGRATION] Error migrating company #${c.id}:`, companyErr?.message || companyErr);
      }
    }

    console.log(`[LOGO MIGRATION] Completed: ${migrated}/${companies.length} logos migrated.`);
  } catch (err: any) {
    console.warn('[LOGO MIGRATION] Startup check skipped due to error:', err?.message || err);
  }
}
