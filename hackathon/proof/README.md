# Proof: the Amplify skill is installed in the AWS Agent Toolkit

The hackathon asks for proof that the Amplify skill was installed in the AWS Agent Toolkit.
These files are the raw terminal output, saved as the commands ran on 2026-12-07 (UTC).

| File | Command | Result |
|---|---|---|
| `01-add-skill.txt` | `aws agent-toolkit add-skill --skill-name aws-amplify` | `Installed aws-amplify (v3) to Claude Code`, exit 0 |
| `02-list-installed.txt` | `aws agent-toolkit list-installed-skills` | `aws-amplify` listed for the agent `Claude Code`, exit 0 |

The skill then loaded in Claude Code as `aws-amplify`, and the move of Seam to Amplify Gen 3 used it.

Note: in `02-list-installed.txt`, the second command (`get-skill-metadata`) failed because no
AWS region was set in that shell. It is not part of the proof and is kept as it ran.

Note: in both files the Windows user name in the skills path is replaced with `<user>`. Nothing else
is changed.
