import type { NextConfig } from 'next';
export default { serverExternalPackages: ['exceljs', 'imapflow', 'mailparser', 'nodemailer'], turbopack: { root: __dirname } } satisfies NextConfig;
