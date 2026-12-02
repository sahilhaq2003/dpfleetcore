declare module 'nodemailer' {
  export interface Transporter {
    sendMail(options: Record<string, unknown>): Promise<unknown>;
  }

  interface NodemailerModule {
    createTransport(options: Record<string, unknown>): Transporter;
  }

  const nodemailer: NodemailerModule;
  export default nodemailer;
}
