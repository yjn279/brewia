Pod::Spec.new do |s|
  s.name = 'PhotoReader'
  s.version = '1.0.0'
  s.summary = '写真に写った文字と色を、端末の中で読む。'
  s.license = 'UNLICENSED'
  s.author = 'yjn279'
  s.homepage = 'https://github.com/yjn279/brewia'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
end
