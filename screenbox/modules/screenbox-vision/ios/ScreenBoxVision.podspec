Pod::Spec.new do |s|
  s.name           = 'ScreenBoxVision'
  s.version        = '1.0.0'
  s.summary        = 'On-device OCR (Apple Vision) and perceptual hashing for ScreenBox'
  s.description    = 'Reads PHAsset images by local identifier, recognizes text with VNRecognizeTextRequest and computes a 256-bit difference hash.'
  s.license        = 'MIT'
  s.author         = 'ScreenBox'
  s.homepage       = 'https://example.invalid'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://example.invalid/screenbox-vision.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
