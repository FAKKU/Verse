var fs = require('fs');
var path = require('path');
var bcrypt = require('bcrypt');
var cls = require('../lib/class');
var Types = require('../../../shared/js/gametypes');

var DATA_FILE = path.resolve(__dirname, '../../local-data.json');

function defaultPlayer(name, passwordHash, email) {
    return {
        name: name,
        pw: passwordHash,
        email: email || '',
        armor: 'clotharmor',
        avatar: 'clotharmor',
        weapon: 'sword1',
        weaponAvatar: 'sword1',
        exp: 0,
        admin: false,
        bannedTime: 0,
        banUseTime: 0,
        inventory: [null, null],
        inventoryNumber: [0, 0],
        achievementFound: [false, false, false, false, false, false, false, false],
        achievementProgress: [0, 0, 0, 0, 0, 0, 0, 0],
        x: 0,
        y: 0,
        chatBanEndTime: 0
    };
}

module.exports = cls.Class.extend({
    init: function() {
        this.players = {};
        this.ipBans = {};
        this.load();
    },

    load: function() {
        try {
            var data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
            this.players = data.players || {};
            this.ipBans = data.ipBans || {};
        } catch(err) {
            this.save();
        }
    },

    save: function() {
        fs.writeFileSync(DATA_FILE, JSON.stringify({
            players: this.players,
            ipBans: this.ipBans
        }, null, 2));
    },

    getPlayer: function(name) {
        return this.players[name] || null;
    },

    checkUserExists: function(name, callback) {
        callback(!!this.getPlayer(name));
    },

    createPlayer: function(player) {
        this.players[player.name] = defaultPlayer(player.name, player.pw, player.email);
        this.save();
        log.info('New local user: ' + player.name);
        player.sendWelcome(
            'clotharmor', 'sword1', 'clotharmor', 'sword1', 0,
            null, 0, 0,
            [null, null], [0, 0],
            [false, false, false, false, false, false, false, false],
            [0, 0, 0, 0, 0, 0, 0, 0],
            player.x, player.y, 0);
    },

    loadPlayer: function(player) {
        var self = this;
        var record = this.getPlayer(player.name);

        if(!record) {
            bcrypt.hash(player.pw, 10, function(err, hash) {
                if(err) {
                    player.connection.sendUTF8('invalidlogin');
                    player.connection.close('Could not create local user: ' + player.name);
                    return;
                }

                self.players[player.name] = defaultPlayer(player.name, hash, player.email);
                self.save();
                log.info('Created missing local user on login: ' + player.name);
                self.loadPlayer(player);
            });
            return;
        }

        bcrypt.compare(player.pw, record.pw, function(err, result) {
            if(err || !result) {
                player.connection.sendUTF8('invalidlogin');
                player.connection.close('Wrong password: ' + player.name);
                return;
            }

            player.sendWelcome(
                record.armor || 'clotharmor',
                record.weapon || 'sword1',
                record.avatar || record.armor || 'clotharmor',
                record.weaponAvatar || record.weapon || 'sword1',
                record.exp || 0,
                record.admin ? 1 : null,
                record.bannedTime || 0,
                record.banUseTime || 0,
                record.inventory || [null, null],
                record.inventoryNumber || [0, 0],
                record.achievementFound || [false, false, false, false, false, false, false, false],
                record.achievementProgress || [0, 0, 0, 0, 0, 0, 0, 0],
                record.x || 0,
                record.y || 0,
                record.chatBanEndTime || 0);
        });
    },

    checkBan: function(player) {
        var ban = this.ipBans[player.connection._connection.remoteAddress];
        if(ban && ban.rtime > Date.now()) {
            player.connection.sendUTF8('ban');
            player.connection.close('IP banned player: ' + player.name);
        }
    },

    banPlayer: function(adminPlayer, banPlayer, days) {
        this.ipBans[banPlayer.connection._connection.remoteAddress] = {
            rtime: Date.now() + (days * 24 * 60 * 60 * 1000),
            time: banPlayer.bannedTime || 1
        };
        this.save();
    },

    chatBan: function(adminPlayer, targetPlayer) {
        targetPlayer.chatBanEndTime = Date.now() + (10 * 60 * 1000);
        this.savePlayer(targetPlayer.name, function(record) {
            record.chatBanEndTime = targetPlayer.chatBanEndTime;
        });
    },

    newBanPlayer: function(adminPlayer, banPlayer) {
        this.banPlayer(adminPlayer, banPlayer, 1);
    },

    banTerm: function(time) {
        return Math.pow(2, time) * 500 * 60;
    },

    savePlayer: function(name, updater) {
        var record = this.getPlayer(name);
        if(!record) {
            return;
        }
        updater(record);
        this.save();
    },

    equipArmor: function(name, armor) {
        this.savePlayer(name, function(record) {
            record.armor = armor;
        });
    },

    equipAvatar: function(name, armor) {
        this.savePlayer(name, function(record) {
            record.avatar = armor;
        });
    },

    equipWeapon: function(name, weapon) {
        this.savePlayer(name, function(record) {
            record.weapon = weapon;
            record.weaponAvatar = weapon;
        });
    },

    setExp: function(name, exp) {
        this.savePlayer(name, function(record) {
            record.exp = exp;
        });
    },

    setInventory: function(name, itemKind, inventoryNumber, itemNumber) {
        if(itemKind) {
            this.savePlayer(name, function(record) {
                record.inventory[inventoryNumber] = Types.getKindAsString(itemKind);
                record.inventoryNumber[inventoryNumber] = itemNumber;
            });
        } else {
            this.makeEmptyInventory(name, inventoryNumber);
        }
    },

    makeEmptyInventory: function(name, number) {
        this.savePlayer(name, function(record) {
            record.inventory[number] = null;
            record.inventoryNumber[number] = 0;
        });
    },

    foundAchievement: function(name, number) {
        this.savePlayer(name, function(record) {
            record.achievementFound[number - 1] = true;
        });
    },

    progressAchievement: function(name, number, progress) {
        this.savePlayer(name, function(record) {
            record.achievementProgress[number - 1] = progress;
        });
    },

    setUsedPubPts: function(name, usedPubPts) {
        this.savePlayer(name, function(record) {
            record.usedPubPts = usedPubPts;
        });
    },

    setCheckpoint: function(name, x, y) {
        this.savePlayer(name, function(record) {
            record.x = x;
            record.y = y;
        });
    },

    loadBoard: function(player) {
        player.send([Types.Messages.BOARD, 'list', 0]);
    },

    writeBoard: function(player, title, content) {
        player.send([Types.Messages.BOARD, 'view', title, content, player.name, 0, 0, 0, Date.now()]);
    },

    writeReply: function(player, content) {
        player.send([Types.Messages.BOARD, 'reply', player.name, content]);
    },

    pushKungWord: function(player, word) {
        player.server.pushKungWord(player, word);
    }
});
