package com.legeros.app;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class LegerUrlsTest {
    private static final String CURRENT = "https://getveril.com";

    @Test
    public void replacesMissingAndRetiredAddresses() {
        assertEquals(CURRENT, LegerUrls.resolve(null, CURRENT));
        assertEquals(CURRENT, LegerUrls.resolve("", CURRENT));
        assertEquals(CURRENT, LegerUrls.resolve("https://getveril.vercel.app", CURRENT));
        assertEquals(CURRENT, LegerUrls.resolve("https://leger-os.vercel.app", CURRENT));
    }

    @Test
    public void keepsOtherSavedAddresses() {
        assertEquals("https://staging.example.com", LegerUrls.resolve("https://staging.example.com", CURRENT));
    }
}
