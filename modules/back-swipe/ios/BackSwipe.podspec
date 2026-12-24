Pod::Spec.new do |s|
  s.name = 'BackSwipe'
  s.version = '1.0.0'
  s.summary = '右へのスワイプで、前の画面へ戻る。'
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
