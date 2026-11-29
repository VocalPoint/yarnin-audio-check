# Yarnin audio check

A GitHub Action that checks every audio file in your repository against Yarnin before it ships: was it made with a
certified human voice, and is there a valid licence for it? Yarnin is proof of permission for human voices: each
voice carries a signed voice passport and sits in a public consent registry.

```yaml
- uses: VocalPoint/yarnin-audio-check@v1
  with:
    path: course/audio
```

The build fails when a certified voice is used without a licence (`fail-on: unlicensed`, the default), or on anything
not authentic and licensed (`fail-on: any`). No API key needed.

More: https://github.com/VocalPoint/yarnin-developers · https://www.yarnin.ca
