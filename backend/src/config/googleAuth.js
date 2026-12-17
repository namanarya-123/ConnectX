// backend/src/config/googleAuth.js
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { User } from "../models/user.model.js";
import crypto from "crypto";
// random token generate karta hai.

passport.use(
    new GoogleStrategy(
        {
            clientID:     process.env.GOOGLE_CLIENT_ID,
            // Client ID Google ko identify karta hai ki OAuth request kis application se aa rahi hai. ye batata hai ki req connectx se aa rahi hain
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            // Client Secret ek confidential key hoti hai jo Google tumhare backend ko deta hai.- Ye prove karta hai ki backend authorized application hai.
            callbackURL:  process.env.GOOGLE_CALLBACK_URL,
            // Callback URL backend ka endpoint hota hai jahan Google successful authentication ke baad user ko redirect karta hai.
        },
        async (accessToken, refreshToken, profile, done) => {
            try {
                // Check if user already exists with this Google ID
                let user = await User.findOne({ googleId: profile.id });

                if (user) {
                    return done(null, user);
                }
                // user phele se login hai to naya user register nahi hoga .. return hi jayega

                // Check if email already registered manually
                const email = profile.emails?.[0]?.value;
                if (email) {
                    user = await User.findOne({ username: email });
                    if (user) {
                        // Link Google ID to existing account
                        user.googleId = profile.id;
                        await user.save();
                        return done(null, user);
                    }
                }

                // Create brand new user
                const newUser = new User({
                    name:     profile.displayName,
                    username: email || `google_${profile.id}`,
                    password: crypto.randomBytes(16).toString("hex"), // dummy password
                    googleId: profile.id,
                    token:    crypto.randomBytes(20).toString("hex"),
                });

                await newUser.save();
                return done(null, newUser);

            } catch (err) {
                return done(err, null);
            }
        }
    )
);

export default passport;