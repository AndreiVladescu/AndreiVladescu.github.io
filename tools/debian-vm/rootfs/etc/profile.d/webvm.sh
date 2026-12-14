# prompt like the desktop terminal: green ~ %, red after a failure
PS1='\[\e[1;32m\]\u@\h\[\e[0m\]:\[\e[1;36m\]\w\[\e[0m\] $( [ $? = 0 ] && printf "\[\e[1;32m\]" || printf "\[\e[1;31m\]")%\[\e[0m\] '
alias ls='ls --color=auto' ll='ls -alF --color=auto' grep='grep --color=auto'
export EDITOR=nano LESS=-R
stty rows 30 cols 100 2>/dev/null
[ -f /etc/motd ] && [ -z "$MOTD_SHOWN" ] && export MOTD_SHOWN=1 && cat /etc/motd
cd ~
