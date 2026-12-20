import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { isVipFounder } from "@/lib/auth/permissions";
import { logUserActivity } from "@/lib/services/activity-service";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID || process.env.GOOGLE_CLIENT_ID || "demo-google-id",
      clientSecret: process.env.AUTH_GOOGLE_SECRET || process.env.GOOGLE_CLIENT_SECRET || "demo-google-secret",
    }),
  ],
  events: {
    async signIn({ user }) {
      if (!user?.id) return;
      if (isVipFounder(user.email)) {
        await prisma.user.update({
          where: { id: user.id },
          data: {
            role: "VIP_ADMIN",
            subscriptionPlan: "LIFETIME",
            subscriptionStatus: "LIFETIME",
            subscriptionExpiresAt: null,
          },
        }).catch(() => {});
      }
      await logUserActivity(user.id, "LOGIN", user.email || undefined);
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
  trustHost: true,
  secret:
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "trading-os-secret-key-309210",
});
