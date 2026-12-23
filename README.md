# STUDIO 808

STUDIO 808 is an Android-focused branded build of [Rustudio](https://github.com/rustudio-org/rustudio), a Roblox place/model editor written in Rust.

## Build source

- Upstream: https://github.com/rustudio-org/rustudio
- Pinned source: `v0.11.4`
- License: GPL-3.0-only
- Target: Android ARM64 (`aarch64-linux-android`)

The Android workflow checks out the pinned upstream source, applies the STUDIO 808 app label and launcher icon, builds the native Android APK with the upstream build script, verifies it, and publishes the APK as a GitHub prerelease.

## Device focus

The first target is Android ARM64 devices, including PowerVR-based phones. Upstream v0.11.4 includes Android thermal/ADPF scaling, Vulkan/GLES compatibility work, renderer memory reductions, and mobile input fixes. Device-specific stability still needs testing on real hardware.

## Important

STUDIO 808 is an independent branded build, not an official Roblox product and not an official Rustudio release. Upstream copyright and GPL-3.0 notices are retained. The workflow and branding modifications in this repository are part of the corresponding build source.
